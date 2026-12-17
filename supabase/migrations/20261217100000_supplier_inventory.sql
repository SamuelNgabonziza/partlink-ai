-- Inventory extends a reviewed private identity. Imported source rows and sourcing snapshots stay intact.
create table public.supplier_inventory (
  catalogue_id uuid primary key references public.catalogue_imports(id) on delete cascade,
  listing_id uuid not null unique default gen_random_uuid(),
  quantity integer not null check (quantity between 0 and 1000000),
  condition text not null check (condition in ('new', 'used', 'refurbished')),
  availability text not null check (availability in ('in-stock', 'out-of-stock', 'backorder')),
  currency text not null check (currency in ('UGX', 'KES', 'USD')),
  price_minor bigint not null check (price_minor between 1 and 900000000000),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default statement_timestamp(),
  published_at timestamptz,
  published_verified_at timestamptz,
  published_role_at timestamptz,
  check (availability <> 'in-stock' or quantity > 0),
  check ((published_at is null and published_verified_at is null and published_role_at is null)
    or (published_at is not null and published_verified_at is not null and published_role_at is not null))
);
create index supplier_inventory_public_cursor on public.supplier_inventory (listing_id) where published_at is not null;

alter table public.supplier_inventory enable row level security;
revoke all on public.supplier_inventory from public, anon, authenticated, service_role;
grant select on public.supplier_inventory to authenticated;
create policy supplier_inventory_owner_read on public.supplier_inventory for select to authenticated
  using ((select auth.jwt()->>'is_anonymous') is distinct from 'true'
    and exists (select from public.catalogue_imports c where c.id = catalogue_id and c.owner_id = (select auth.uid()))
    and exists (select from public.supplier_business_profiles b where b.user_id = (select auth.uid())));

create function public.save_supplier_inventory(p_id uuid, p_revision integer, p_part jsonb, p_quantity integer,
  p_condition text, p_availability text, p_currency text, p_price_minor bigint, p_reviewed boolean,
  p_publish boolean, p_publish_authorized boolean) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  part public.catalogue_imports%rowtype;
  inventory public.supplier_inventory%rowtype;
  verified timestamptz;
  role_assigned timestamptz;
  listed timestamptz;
begin
  if actor is null or (select auth.jwt()->>'is_anonymous') = 'true'
    or not exists (select from public.supplier_business_profiles where user_id = actor)
  then raise exception 'Supplier profile required' using errcode = '42501'; end if;

  -- The catalogue row also serializes the first save when an inventory row does not yet exist.
  select * into part from public.catalogue_imports where id = p_id and owner_id = actor for update;
  if not found then raise exception 'Inventory record unavailable' using errcode = '42501'; end if;
  select * into inventory from public.supplier_inventory where catalogue_id = p_id;
  if p_revision is distinct from coalesce(inventory.revision, 0)
  then raise exception 'Inventory changed; reload before saving' using errcode = '40001'; end if;

  if p_reviewed is distinct from true or p_publish is null or p_part is null or jsonb_typeof(p_part) <> 'object'
    or exists (select from unnest(array['manufacturer','model','partNumber','category']) as fields(key)
      where jsonb_typeof(p_part->fields.key) is distinct from 'string')
    or octet_length(p_part::text) > 4300 or jsonb_typeof(p_part->'attributes') is distinct from 'object'
  then raise exception 'Review the catalogue changes before saving' using errcode = '23514'; end if;
  if exists (select from jsonb_each(p_part->'attributes') f(k,v)
      where k !~ '^[a-z][a-z0-9_-]{0,39}$' or jsonb_typeof(v) <> 'string'
        or char_length(v #>> '{}') not between 1 and 80 or (v #>> '{}') ~ '[[:cntrl:]]')
    or (select count(*) from jsonb_each(p_part->'attributes')) > 12
    or (p_part->>'manufacturer') ~ '[[:cntrl:]]' or (p_part->>'model') ~ '[[:cntrl:]]'
    or (p_part->>'partNumber') ~ '[[:cntrl:]]' or (p_part->>'category') ~ '[[:cntrl:]]'
  then raise exception 'Invalid catalogue fields' using errcode = '23514'; end if;

  if p_publish then
    -- Share only supplier-created identifiers with a fresh explicit publication permission.
    select b.verified_at, r.assigned_at into verified, role_assigned
    from public.supplier_business_profiles b
    join public.account_roles r on r.user_id = b.user_id and r.role = 'supplier'
    join public.supplier_profiles s on s.user_id = b.user_id
    where b.user_id = actor and b.verification_status = 'verified';
    if verified is null or role_assigned is null or part.rights <> 'original' or p_publish_authorized is distinct from true
    then raise exception 'Public publication unavailable' using errcode = '42501'; end if;
    listed := coalesce(inventory.published_at, statement_timestamp());
  end if;

  -- Keep the original row, rights and source fields as a separate immutable provenance record.
  update public.catalogue_imports set manufacturer = p_part->>'manufacturer', model = p_part->>'model',
    part_number = p_part->>'partNumber', category = p_part->>'category', attributes = p_part->'attributes'
    where id = p_id and owner_id = actor;
  insert into public.supplier_inventory as i
    (catalogue_id, quantity, condition, availability, currency, price_minor, published_at, published_verified_at, published_role_at)
  values (p_id, p_quantity, p_condition, p_availability, p_currency, p_price_minor, listed, verified, role_assigned)
  on conflict (catalogue_id) do update set quantity = excluded.quantity, condition = excluded.condition,
    availability = excluded.availability, currency = excluded.currency, price_minor = excluded.price_minor,
    published_at = excluded.published_at, published_verified_at = excluded.published_verified_at,
    published_role_at = excluded.published_role_at, updated_at = statement_timestamp(), revision = i.revision + 1
  returning revision into p_revision;
  return p_revision;
end;
$$;
revoke all on function public.save_supplier_inventory(uuid, integer, jsonb, integer, text, text, text, bigint, boolean, boolean, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.save_supplier_inventory(uuid, integer, jsonb, integer, text, text, text, bigint, boolean, boolean, boolean)
  to authenticated;

-- This view is deliberately private and inherits the caller's RLS.
create view public.supplier_inventory_rows with (security_invoker = true) as
select c.id, c.owner_id, c.manufacturer, c.model, c.part_number, c.category, c.attributes, c.rights,
  i.quantity, i.condition, i.availability, i.currency, i.price_minor, coalesce(i.revision, 0) as revision,
  coalesce(i.updated_at, c.created_at) as updated_at,
  coalesce(i.published_at is not null and b.verification_status = 'verified'
    and i.published_verified_at = b.verified_at and i.published_role_at = r.assigned_at
    and s.user_id is not null and c.rights = 'original', false) as published
from public.catalogue_imports c
join public.supplier_business_profiles b on b.user_id = c.owner_id
left join public.supplier_inventory i on i.catalogue_id = c.id
left join public.account_roles r on r.user_id = c.owner_id and r.role = 'supplier'
left join public.supplier_profiles s on s.user_id = c.owner_id;
revoke all on public.supplier_inventory_rows from public, anon, authenticated, service_role;
grant select on public.supplier_inventory_rows to authenticated;

create function public.list_supplier_inventory(p_search text, p_filter text, p_page integer) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with owned as materialized (select * from public.supplier_inventory_rows where owner_id = (select auth.uid())),
  filtered as materialized (
    select * from owned where strpos(lower(concat_ws(' ', manufacturer, model, part_number, category)), lower(left(coalesce(p_search,''),120))) > 0
      or coalesce(p_search,'') = ''
  ),
  matching as materialized (
    select * from filtered where p_filter = 'all' or (p_filter = 'available' and availability = 'in-stock')
      or (p_filter = 'unavailable' and availability is distinct from 'in-stock')
      or (p_filter = 'low' and availability = 'in-stock' and quantity between 1 and 5)
      or (p_filter = 'published' and published)
  )
  select jsonb_build_object(
    'summary', (select jsonb_build_object('total', count(*), 'available', count(*) filter (where availability = 'in-stock'),
      'unavailable', count(*) filter (where availability is distinct from 'in-stock'),
      'low', count(*) filter (where availability = 'in-stock' and quantity between 1 and 5)) from owned),
    'totalFound', (select count(*) from matching),
    'rows', coalesce((select jsonb_agg(to_jsonb(p) - 'owner_id' order by p.updated_at desc, p.id)
      from (select * from matching order by updated_at desc, id offset (greatest(1,least(p_page,10000))-1)*20 limit 20) p),'[]'::jsonb),
    'recent', coalesce((select jsonb_agg(to_jsonb(q) order by q.updated_at desc, q.id)
      from (select id, part_number, updated_at from owned where revision > 0 order by updated_at desc, id limit 5) q),'[]'::jsonb)
  );
$$;
revoke all on function public.list_supplier_inventory(text, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.list_supplier_inventory(text, text, integer) to authenticated;

-- Public read returns only the explicitly authorized commercial projection. Stored private identity
-- and contact rows remain inaccessible. Revocations take effect on the next uncached request.
create function public.list_public_supplier_offers(p_after uuid default null)
returns table (listing_id uuid, manufacturer text, model text, part_number text, category text, condition text,
  availability text, currency text, price_minor bigint)
language sql stable security definer set search_path = ''
as $$
  select i.listing_id, c.manufacturer, c.model, c.part_number, c.category, i.condition, i.availability, i.currency, i.price_minor
  from public.supplier_inventory i
  join public.catalogue_imports c on c.id = i.catalogue_id and c.rights = 'original'
  join public.supplier_business_profiles b on b.user_id = c.owner_id and b.verification_status = 'verified'
    and b.verified_at = i.published_verified_at
  join public.account_roles r on r.user_id = c.owner_id and r.role = 'supplier' and r.assigned_at = i.published_role_at
  join public.supplier_profiles s on s.user_id = c.owner_id
  where i.published_at is not null and (p_after is null or i.listing_id > p_after)
  order by i.listing_id limit 21;
$$;
revoke all on function public.list_public_supplier_offers(uuid) from public, anon, authenticated, service_role;
grant execute on function public.list_public_supplier_offers(uuid) to anon, authenticated;
