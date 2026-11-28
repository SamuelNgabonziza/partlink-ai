
-- Supplier eligibility is provisioned by a trusted operator through account_roles.
create table public.supplier_profiles (
  user_id uuid primary key references public.profiles(user_id) on delete cascade,
  trading_name text not null check (length(btrim(trading_name)) between 1 and 160),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Requests contain only shareable scope. Private repair job, quote and contact fields live elsewhere.
create table public.sourcing_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(user_id) on delete cascade default auth.uid(),
  device_model text not null check (length(btrim(device_model)) between 1 and 160),
  part_number text check (length(btrim(part_number)) between 1 and 120),
  component text not null check (component in ('keyboard', 'touchpad')),
  scope text not null check (length(btrim(scope)) between 1 and 1200),
  fulfillment_area text check (length(btrim(fulfillment_area)) between 1 and 120),
  quantity integer not null default 1 check (quantity between 1 and 10000),
  status text not null default 'draft' check (status in ('draft', 'open', 'closed', 'cancelled')),
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id)
);
create index sourcing_requests_owner on public.sourcing_requests (owner_id, updated_at desc, id);

create table public.sourcing_participants (
  owner_id uuid not null default auth.uid(),
  request_id uuid not null,
  supplier_id uuid not null references public.supplier_profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, request_id, supplier_id),
  foreign key (owner_id, request_id) references public.sourcing_requests (owner_id, id) on delete cascade,
  check (owner_id <> supplier_id)
);
create index sourcing_participants_supplier on public.sourcing_participants (supplier_id, request_id);

create table public.supplier_offers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  request_id uuid not null,
  supplier_id uuid references public.supplier_profiles(user_id) on delete cascade,
  origin text not null check (origin in ('manual', 'authenticated-supplier')),
  manual_source text check (length(btrim(manual_source)) between 1 and 160),
  simulated boolean not null default false,
  status text not null default 'active' check (status in ('active', 'withdrawn')),
  availability text not null default 'unknown' check (availability in ('unknown', 'in-stock', 'out-of-stock', 'backorder')),
  condition text not null check (condition in ('new', 'used', 'refurbished', 'unspecified')),
  unit_price_minor bigint not null check (unit_price_minor between 0 and 900000000000),
  currency text not null default 'UGX' check (currency ~ '^[A-Z]{3}$'),
  quantity integer not null check (quantity between 1 and 10000),
  observed_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  foreign key (owner_id, request_id) references public.sourcing_requests (owner_id, id) on delete cascade,
  check ((origin = 'manual' and supplier_id is null and manual_source is not null)
      or (origin = 'authenticated-supplier' and supplier_id is not null and supplier_id <> owner_id
        and manual_source is null and not simulated)),
  check (isfinite(observed_at) and observed_at <= created_at),
  check (expires_at is null or (isfinite(expires_at) and expires_at > observed_at)),
  check (availability <> 'in-stock' or expires_at is not null)
);
create index supplier_offers_request on public.supplier_offers (owner_id, request_id, created_at desc, id);
create index supplier_offers_supplier on public.supplier_offers (supplier_id, created_at desc, id) where supplier_id is not null;

do $$
declare
  table_name text;
begin
  foreach table_name in array array['supplier_profiles', 'sourcing_requests', 'sourcing_participants', 'supplier_offers'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', table_name);
    execute format('grant select on public.%I to authenticated', table_name);
    execute format($policy$create policy permanent_account on public.%I as restrictive for all to authenticated
      using ((select auth.jwt()->>'is_anonymous') is distinct from 'true')
      with check ((select auth.jwt()->>'is_anonymous') is distinct from 'true')$policy$, table_name);
  end loop;
  foreach table_name in array array['supplier_profiles', 'sourcing_requests', 'supplier_offers'] loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function partlink_internal.touch_updated_at()', table_name);
  end loop;
end
$$;

create function partlink_internal.guard_sourcing_request() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status not in ('draft', 'open') then
      raise exception 'A request must start as draft or open' using errcode = '23514';
    end if;
  elsif old.status in ('closed', 'cancelled') then
    raise exception 'A closed or cancelled request is immutable' using errcode = '23514';
  elsif old.status = 'open' then
    if new.status = 'draft' or
      (new.device_model, new.part_number, new.component, new.scope, new.fulfillment_area, new.quantity)
      is distinct from
      (old.device_model, old.part_number, old.component, old.scope, old.fulfillment_area, old.quantity) then
      raise exception 'Use a new request to change a shared sourcing scope' using errcode = '23514';
    end if;
  elsif new.status = 'closed' then
    raise exception 'Only open requests can be closed' using errcode = '23514';
  end if;
  if new.status = 'open' and new.opened_at is null then
    new.opened_at := statement_timestamp();
  end if;
  return new;
end
$$;

revoke all on function partlink_internal.guard_sourcing_request() from public, anon, authenticated, service_role;
create trigger guard_sourcing_request before insert or update on public.sourcing_requests
  for each row execute function partlink_internal.guard_sourcing_request();

create policy supplier_profile_owner on public.supplier_profiles for all to authenticated
  using (user_id = (select auth.uid()) and exists (
    select 1 from public.account_roles r where r.user_id = (select auth.uid()) and r.role = 'supplier'))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.account_roles r where r.user_id = (select auth.uid()) and r.role = 'supplier'));

create policy request_owner on public.sourcing_requests for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy participant_owner on public.sourcing_participants for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy participant_supplier_read on public.sourcing_participants for select to authenticated
  using (supplier_id = (select auth.uid()) and exists (
    select 1 from public.account_roles r where r.user_id = (select auth.uid()) and r.role = 'supplier'));

create policy request_supplier_read on public.sourcing_requests for select to authenticated
  using (status in ('open', 'closed') and exists (
    select 1 from public.sourcing_participants p
    where (p.owner_id, p.request_id) = (sourcing_requests.owner_id, sourcing_requests.id)
      and p.supplier_id = (select auth.uid())
  ));

create policy offer_customer_read on public.supplier_offers for select to authenticated
  using (owner_id = (select auth.uid()));
create policy offer_customer_manual on public.supplier_offers for all to authenticated
  using (owner_id = (select auth.uid()) and origin = 'manual')
  with check (owner_id = (select auth.uid()) and origin = 'manual');

create policy offer_supplier_read on public.supplier_offers for select to authenticated
  using (origin = 'authenticated-supplier' and supplier_id = (select auth.uid()) and exists (
    select 1 from public.sourcing_requests q
    where (q.owner_id, q.id) = (supplier_offers.owner_id, supplier_offers.request_id)
      and q.status in ('open', 'closed')
  ));
create policy offer_supplier_insert on public.supplier_offers for insert to authenticated
  with check (origin = 'authenticated-supplier' and supplier_id = (select auth.uid()) and exists (
    select 1 from public.sourcing_requests q
    where (q.owner_id, q.id) = (supplier_offers.owner_id, supplier_offers.request_id)
      and q.status = 'open'
  ));
create policy offer_supplier_update on public.supplier_offers for update to authenticated
  using (origin = 'authenticated-supplier' and supplier_id = (select auth.uid()) and exists (
    select 1 from public.sourcing_requests q
    where (q.owner_id, q.id) = (supplier_offers.owner_id, supplier_offers.request_id) and q.status = 'open'
  ))
  with check (origin = 'authenticated-supplier' and supplier_id = (select auth.uid()) and exists (
    select 1 from public.sourcing_requests q
    where (q.owner_id, q.id) = (supplier_offers.owner_id, supplier_offers.request_id) and q.status = 'open'
  ));

grant update (trading_name) on public.supplier_profiles to authenticated;
grant insert (id, device_model, part_number, component, scope, fulfillment_area, quantity, status),
  update (device_model, part_number, component, scope, fulfillment_area, quantity, status) on public.sourcing_requests to authenticated;
grant insert (request_id, supplier_id), delete on public.sourcing_participants to authenticated;
grant insert (id, owner_id, request_id, supplier_id, origin, manual_source, simulated, status, availability,
  condition, unit_price_minor, currency, quantity, observed_at, expires_at),
  update (status, availability, condition, unit_price_minor, quantity, expires_at), delete on public.supplier_offers to authenticated;
