create table public.market_orders (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  accepted_version integer not null,
  buyer_id uuid not null,
  supplier_id uuid not null,
  stock_id uuid references public.supplier_inventory(catalogue_id) on delete set null,
  listing_id uuid not null,
  terms jsonb not null check (jsonb_typeof(terms) = 'object' and octet_length(terms::text) <= 6000),
  quantity integer not null check (quantity between 1 and 999),
  state text not null default 'pending' check (state in ('pending','confirmed','preparing','ready','dispatched','collected',
    'delivered','completed','cancelled','rejected')),
  version integer not null default 1 check (version between 1 and 250),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  expires_at timestamptz not null check (expires_at > created_at),
  fulfilled_at timestamptz,
  foreign key (buyer_id, request_id) references public.sourcing_requests(owner_id,id) on delete cascade,
  foreign key (request_id, accepted_version) references public.sourcing_quote_events(request_id,version) on delete cascade,
  check (buyer_id <> supplier_id),
  check ((fulfilled_at is not null) = (state in ('dispatched','collected','delivered','completed')))
);
create index market_orders_stock_holds on public.market_orders(stock_id,expires_at)
  where state in ('pending','confirmed','preparing','ready');
create index market_orders_stock_fulfilled on public.market_orders(stock_id) where fulfilled_at is not null;
create index market_orders_buyers on public.market_orders(buyer_id,updated_at desc,id);
create index market_orders_suppliers on public.market_orders(supplier_id,updated_at desc,id);

create table public.market_order_events (
  order_id uuid not null references public.market_orders(id) on delete cascade,
  version integer not null,
  operation_id uuid not null,
  actor_side text not null check (actor_side in ('buyer','supplier')),
  action text not null check (action in ('place','confirm','prepare','ready','dispatch','collect','receive',
    'complete','cancel','reject','arrange')),
  occurred_at timestamptz not null,
  note text check (char_length(note) between 1 and 300),
  primary key (order_id,version),
  unique (order_id, operation_id)
);
alter table public.market_orders enable row level security;
alter table public.market_order_events enable row level security;
revoke all on public.market_orders, public.market_order_events from public, anon, authenticated, service_role;
grant select on public.market_orders, public.market_order_events to authenticated;
create policy market_orders_participants on public.market_orders for select to authenticated using (
  (select auth.jwt()->>'is_anonymous') is distinct from 'true' and
  ((select auth.uid()) = buyer_id or (select auth.uid()) = supplier_id));
create policy market_order_history_participants on public.market_order_events for select to authenticated using (
  exists (select from public.market_orders o where o.id = order_id));

-- The order row is the reservation ledger. Expired pending holds contribute zero.
create function partlink_internal.stock_reserved(stock uuid, as_of timestamptz) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(quantity),0)::integer from public.market_orders
  where stock_id = stock and state in ('pending','confirmed','preparing','ready')
    and (state <> 'pending' or expires_at > as_of);
$$;
revoke all on function partlink_internal.stock_reserved(uuid,timestamptz) from public, anon, authenticated, service_role;

create function partlink_internal.guard_reserved_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare held integer;
begin
  if tg_table_name = 'catalogue_imports' then
    perform 1 from public.supplier_inventory where catalogue_id = old.id for update;
    if partlink_internal.stock_reserved(old.id, clock_timestamp()) > 0 then
      raise check_violation using message = 'The part identity cannot change while units are reserved';
    end if;
  else
    held := partlink_internal.stock_reserved(old.catalogue_id,clock_timestamp());
    if new.quantity < held or (held > 0 and (new.condition,new.currency) is distinct from (old.condition,old.currency)) then
      raise check_violation using message = 'This change conflicts with reserved stock';
    end if;
  end if;
  return new;
end
$$;
revoke all on function partlink_internal.guard_reserved_stock() from public, anon, authenticated, service_role;
create trigger catalogue_reserved_identity before update of manufacturer,model,part_number,category,attributes,owner_id
  on public.catalogue_imports for each row
  when ((old.manufacturer,old.model,old.part_number,old.category,old.attributes,old.owner_id) is distinct from
        (new.manufacturer,new.model,new.part_number,new.category,new.attributes,new.owner_id))
  execute function partlink_internal.guard_reserved_stock();
create trigger inventory_reserved_quantity before update of quantity,condition,currency
  on public.supplier_inventory for each row execute function partlink_internal.guard_reserved_stock();

create function public.read_inventory_reservations(p_stock uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(i.catalogue_id, jsonb_build_object(
    'reserved', x.held,'available',case when i.availability = 'in-stock' then i.quantity - x.held else 0 end,
    'fulfilled',(select coalesce(sum(o.quantity),0) from public.market_orders o
      where o.stock_id = i.catalogue_id and o.fulfilled_at is not null))),'{}'::jsonb)
  from public.supplier_inventory i join public.catalogue_imports c on c.id = i.catalogue_id
  cross join lateral (select partlink_internal.stock_reserved(i.catalogue_id,statement_timestamp()) as held) x
  where c.owner_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true'
    and cardinality(p_stock) <= 21 and i.catalogue_id = any(p_stock);
$$;
revoke all on function public.read_inventory_reservations(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.read_inventory_reservations(uuid[]) to authenticated;

create function partlink_internal.lock_order_supplier(seller uuid) returns boolean
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.supplier_business_profiles where user_id = seller and verification_status = 'verified' for share;
  if not found then return false; end if;
  perform 1 from public.account_roles where user_id = seller and role = 'supplier' for share;
  if not found then return false; end if;
  perform 1 from public.supplier_profiles where user_id = seller for share;
  return found;
end
$$;
revoke all on function partlink_internal.lock_order_supplier(uuid) from public, anon, authenticated, service_role;

create function public.place_market_order(p_request uuid, p_quote_version integer, p_operation uuid, p_confirm boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  request public.sourcing_requests%rowtype;
  accepted public.sourcing_quote_events%rowtype;
  inventory public.supplier_inventory%rowtype;
  listing partlink_internal.marketplace_offers%rowtype;
  offer public.supplier_offers%rowtype;
  order_id uuid;
  amount integer;
  occurred timestamptz;
begin
  if actor is null or auth.jwt()->>'is_anonymous' = 'true' or p_confirm is distinct from true or p_operation is null then
    raise insufficient_privilege;
  end if;
  select * into request from public.sourcing_requests where id = p_request and owner_id = actor and market_state = 'accepted' for update;
  if not found then raise insufficient_privilege; end if;
  select * into accepted from public.sourcing_quote_events
    where request_id = request.id and version = request.market_version and action = 'accept';
  if not found or (accepted.terms->>'quoteVersion')::int is distinct from p_quote_version then
    raise check_violation using message = 'The accepted quotation revision changed';
  end if;
  select id into order_id from public.market_orders where request_id = p_request;
  if found then return order_id; end if;
  select * into offer from public.supplier_offers where request_id = request.id and response = 'accepted';
  if not found or not partlink_internal.lock_order_supplier(offer.supplier_id) or not exists (
    select from public.sourcing_participants p where p.request_id = request.id and p.supplier_id = offer.supplier_id
  ) then raise check_violation using message = 'The selected supplier is no longer eligible'; end if;

  select * into inventory from public.supplier_inventory where listing_id = request.market_listing for update;
  if not found then raise check_violation using message = 'The published offer is unavailable'; end if;
  select * into listing from partlink_internal.marketplace_offers where listing_id = inventory.listing_id;
  occurred := clock_timestamp();
  if not found or inventory.published_at is distinct from request.market_publication_at
    or (listing.supplier_id,listing.supplier_name,listing.manufacturer,listing.model,listing.part_number,listing.category,
        listing.condition,listing.currency) is distinct from
       (request.market_seller,request.market_supplier_name,request.manufacturer,request.device_model,request.part_number,
        request.market_category,request.market_condition,request.quote_currency)
    or (accepted.terms->>'validUntil')::timestamptz <= occurred
    or partlink_internal.sourcing_has_exclusion(request,offer) then
    raise check_violation using message = 'The accepted quotation is no longer orderable';
  end if;
  amount := (accepted.terms->>'offeredQuantity')::integer;
  if inventory.availability <> 'in-stock' or amount > inventory.quantity - partlink_internal.stock_reserved(inventory.catalogue_id,occurred) then
    raise check_violation using message = 'There are not enough available units to reserve';
  end if;
  insert into public.market_orders (request_id,accepted_version,buyer_id,supplier_id,stock_id,listing_id,
    terms,quantity,created_at,updated_at,expires_at)
  values (request.id,accepted.version,actor,offer.supplier_id,inventory.catalogue_id,inventory.listing_id,
    accepted.terms,amount,occurred,occurred,least(occurred + interval '48 hours',(accepted.terms->>'validUntil')::timestamptz))
    returning id into order_id;
  insert into public.market_order_events values (order_id,1,p_operation,'buyer','place',occurred,null);
  return order_id;
end
$$;
revoke all on function public.place_market_order(uuid,integer,uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.place_market_order(uuid,integer,uuid,boolean) to authenticated;

create function public.advance_market_order(p_order uuid, p_version integer, p_operation uuid, p_action text,
  p_confirm boolean, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  current_order public.market_orders%rowtype;
  prior public.market_order_events%rowtype;
  inventory public.supplier_inventory%rowtype;
  buyer boolean;
  side text;
  next_state text;
  occurred timestamptz;
  handoff boolean;
  note text := nullif(btrim(p_note),'');
begin
  if actor is null or auth.jwt()->>'is_anonymous' = 'true' or p_confirm is distinct from true or p_operation is null then
    raise insufficient_privilege;
  end if;
  select * into current_order from public.market_orders where id = p_order and actor in (buyer_id,supplier_id) for update;
  if not found then raise insufficient_privilege; end if;
  buyer := actor = current_order.buyer_id;
  side := case when buyer then 'buyer' else 'supplier' end;
  select * into prior from public.market_order_events where order_id=p_order and operation_id=p_operation;
  if found then
    if prior.actor_side=side and prior.action=p_action then return p_order; end if;
    raise check_violation;
  end if;
  if p_version is distinct from current_order.version or current_order.version >= 250 or length(note) > 300
    or note ~ '[[:cntrl:]]' or note ~* '[[:alnum:]_.+-]+@[[:alnum:].-]+[.][[:alpha:]]{2,}' then raise check_violation; end if;

  next_state := case
    when buyer and p_action='receive' and current_order.state in ('dispatched','collected') then 'delivered'
    when buyer and p_action='complete' and current_order.state='delivered' then 'completed'
    when p_action='cancel' and current_order.state in ('pending','confirmed','preparing','ready') then 'cancelled'
    when not buyer and p_action='reject' and current_order.state='pending' then 'rejected'
    when not buyer and p_action='confirm' and current_order.state='pending' then 'confirmed'
    when not buyer and p_action='prepare' and current_order.state='confirmed' then 'preparing'
    when not buyer and p_action='ready' and current_order.state='preparing' and current_order.terms->>'fulfillment'='collection' then 'ready'
    when not buyer and p_action='dispatch' and current_order.state='preparing' and current_order.terms->>'fulfillment'='delivery' then 'dispatched'
    when not buyer and p_action='collect' and current_order.state='ready' and current_order.terms->>'fulfillment'='collection' then 'collected'
    when not buyer and p_action='arrange' and current_order.state in ('confirmed','preparing','ready') and note is not null
      and current_order.version < 245 then current_order.state end;
  if next_state is null then raise check_violation using message = 'This action is unavailable for the current status'; end if;

  handoff := next_state in ('dispatched','collected');
  if p_action not in ('receive','complete','cancel','reject') then
    if not partlink_internal.lock_order_supplier(current_order.supplier_id) then raise insufficient_privilege; end if;
    select * into inventory from public.supplier_inventory where catalogue_id=current_order.stock_id for update;
    if not found or inventory.quantity < current_order.quantity then
      raise check_violation using message = 'The reserved physical stock is unavailable';
    end if;
  end if;
  occurred := clock_timestamp();
  if current_order.state='pending' and current_order.expires_at <= occurred then
    raise check_violation using message = 'The pending reservation expired';
  end if;

  update public.market_orders set state=next_state,version=version+1,updated_at=occurred,
    fulfilled_at=case when handoff then occurred else fulfilled_at end where id=p_order;
  if handoff then
    update public.supplier_inventory set quantity=quantity-current_order.quantity,revision=revision+1,updated_at=occurred,
      availability=case when quantity=current_order.quantity and availability='in-stock' then 'out-of-stock' else availability end
      where catalogue_id=inventory.catalogue_id;
    update public.supplier_inventory set marketplace=inventory.marketplace where catalogue_id=inventory.catalogue_id;
  end if;
  insert into public.market_order_events values (p_order,current_order.version+1,p_operation,side,p_action,occurred,note);
  return p_order;
end
$$;
revoke all on function public.advance_market_order(uuid,integer,uuid,text,boolean,text) from public, anon, authenticated, service_role;
grant execute on function public.advance_market_order(uuid,integer,uuid,text,boolean,text) to authenticated;

create function public.read_market_orders(p_order uuid default null, p_request uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with accessible as (
    select *, buyer_id=(select auth.uid()) as buyer from public.market_orders
      where (p_order is null or id=p_order) and (p_request is null or request_id=p_request) order by updated_at desc,id limit 60
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'requestId',o.request_id,'buyer',o.buyer,'version',o.version,
    'createdAt',o.created_at,'expiresAt',o.expires_at,'fulfilledAt',o.fulfilled_at,
    'state',case when o.state='pending' and o.expires_at <= statement_timestamp() then 'expired' else o.state end,
    'reserved',case when o.stock_id is not null and (o.state in ('confirmed','preparing','ready') or
      (o.state='pending' and o.expires_at > statement_timestamp())) then o.quantity else 0 end,
    'quantity',o.quantity,'terms',o.terms - 'supplier',
    'events',case when p_order is not null then (select jsonb_agg(jsonb_build_object('action',e.action,'side',e.actor_side,
      'at',e.occurred_at,'note',e.note,'version',e.version) order by e.version)
      from public.market_order_events e where e.order_id=o.id) end) order by o.updated_at desc,o.id),'[]'::jsonb)
  from accessible o;
$$;
revoke all on function public.read_market_orders(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_market_orders(uuid,uuid) to authenticated;

-- Keep public availability useful without exposing private stock counts.
create or replace view partlink_internal.marketplace_offers as
select i.listing_id, b.marketplace_id as supplier_id, b.business_name as supplier_name,
  b.locality, b.country_code, c.manufacturer, c.model, c.part_number, c.category,
  i.marketplace->>'name' as component_name, i.marketplace->'specifications' as specifications,
  (i.marketplace->>'declares_fit')::boolean as supplier_declares_fit, i.condition, case when i.availability='in-stock' and i.quantity <= partlink_internal.stock_reserved(i.catalogue_id,statement_timestamp()) then 'out-of-stock' else i.availability end as availability,
  i.currency, i.price_minor, i.updated_at
from public.supplier_inventory i
join public.catalogue_imports c on c.id = i.catalogue_id and c.rights = 'original'
join public.supplier_business_profiles b on b.user_id = c.owner_id and b.verification_status = 'verified'
  and b.verified_at = i.published_verified_at
join public.account_roles r on r.user_id = c.owner_id and r.role = 'supplier' and r.assigned_at = i.published_role_at
join public.supplier_profiles s on s.user_id = c.owner_id
where i.marketplace is not null and i.published_at is not null;

create or replace function public.list_public_supplier_offers(p_after uuid default null)
returns table (listing_id uuid, manufacturer text, model text, part_number text, category text, condition text,
  availability text, currency text, price_minor bigint)
language sql stable security definer set search_path = ''
as $$
  select i.listing_id, c.manufacturer, c.model, c.part_number, c.category, i.condition, case when i.availability='in-stock' and i.quantity <= partlink_internal.stock_reserved(i.catalogue_id,statement_timestamp()) then 'out-of-stock' else i.availability end, i.currency, i.price_minor
  from public.supplier_inventory i
  join public.catalogue_imports c on c.id = i.catalogue_id and c.rights = 'original'
  join public.supplier_business_profiles b on b.user_id = c.owner_id and b.verification_status = 'verified'
    and b.verified_at = i.published_verified_at
  join public.account_roles r on r.user_id = c.owner_id and r.role = 'supplier' and r.assigned_at = i.published_role_at
  join public.supplier_profiles s on s.user_id = c.owner_id
  where i.published_at is not null and (p_after is null or i.listing_id > p_after)
  order by i.listing_id limit 21;
$$;
