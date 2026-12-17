-- Reuse the PartRadar request, invitation and offer. Commercial events retain each version.
alter table public.supplier_business_profiles add column accepts_marketplace_quotes boolean not null default false;
grant update (accepts_marketplace_quotes) on public.supplier_business_profiles to authenticated;

alter table public.sourcing_requests
  add column market_listing uuid,
  add column market_seller uuid,
  add column market_publication_at timestamptz,
  add column market_supplier_name text,
  add column market_category text,
  add column market_condition text,
  add column market_state text,
  add column market_version integer,
  add column market_fulfillment text,
  add column market_required_by date,
  add column market_deadline timestamptz,
  drop constraint sourcing_requests_component_check,
  drop constraint sourcing_requests_part_number_check,
  add constraint request_component check (component in ('keyboard','touchpad') or (market_listing is not null and component = 'other')),
  add constraint request_part_number check (part_number is null or
    char_length(btrim(part_number)) between 1 and case when market_listing is null then 120 else 160 end),
  add constraint market_request_scope check (
    (market_listing is null and market_state is null) or
    (market_listing is not null and market_seller is not null and market_publication_at is not null
      and market_supplier_name is not null and market_category is not null
      and market_condition is not null and market_fulfillment is not null and market_fulfillment in ('delivery','collection')
      and market_deadline is not null and quantity between 1 and 999 and not collaboration and not training
      and market_version is not null and market_version between 1 and 250 and market_state is not null
      and ((status = 'draft' and market_state = 'draft')
      or (status = 'open' and market_state in ('requested','under-review','quoted','revision-requested'))
      or (status = 'closed' and market_state = 'accepted')
      or (status = 'cancelled' and market_state in ('declined','withdrawn')))));

create index sourcing_requests_market_recent on public.sourcing_requests (updated_at desc, id) where market_listing is not null;

create policy market_request_supplier_cancelled on public.sourcing_requests for select to authenticated
  using (market_listing is not null and status = 'cancelled' and opened_at is not null and exists (
    select from public.sourcing_participants p where (p.owner_id,p.request_id) = (sourcing_requests.owner_id,sourcing_requests.id)
      and p.supplier_id = (select auth.uid())
  ));

create table public.sourcing_quote_events (
  request_id uuid not null references public.sourcing_requests(id) on delete cascade,
  version integer not null check (version between 1 and 250),
  operation_id uuid not null,
  actor_side text not null check (actor_side in ('buyer','supplier')),
  action text not null check (action in ('draft','send','review','quote','counter','accept','decline','withdraw','withdraw-quote')),
  occurred_at timestamptz not null,
  note text check (char_length(note) between 1 and 600),
  terms jsonb check (terms is null or (jsonb_typeof(terms) = 'object' and octet_length(terms::text) <= 6000)),
  proposal jsonb check (proposal is null or (action = 'counter' and jsonb_typeof(proposal) = 'object' and octet_length(proposal::text) <= 300)),
  primary key (request_id, version),
  unique (request_id, operation_id),
  check ((action in ('quote','accept')) = (terms is not null))
);
alter table public.sourcing_quote_events enable row level security;
revoke all on public.sourcing_quote_events from public, anon, authenticated, service_role;
grant select on public.sourcing_quote_events to authenticated;
-- Existing request and participant RLS governs events. Keep unsent buyer drafts private.
create policy market_quote_events_participants on public.sourcing_quote_events for select to authenticated using (
  (select auth.jwt()->>'is_anonymous') is distinct from 'true' and exists (
    select from public.sourcing_requests q where q.id = request_id
      and (q.owner_id = (select auth.uid()) or action <> 'draft')
  )
);

-- Existing collaboration protection also covers marketplace rows. The legacy RPC
-- scopes its operations to collaboration = true and cannot mutate marketplace rows.
create or replace function partlink_internal.guard_collaboration_write() returns trigger
language plpgsql set search_path = '' as $$
declare request_key uuid;
begin
  if current_user in ('authenticated', 'anon', 'service_role') then
    if tg_table_name = 'sourcing_requests' then
      if (tg_op <> 'DELETE' and (new.collaboration or new.market_listing is not null))
        or (tg_op <> 'INSERT' and (old.collaboration or old.market_listing is not null)) then
        raise insufficient_privilege using message = 'Use approved request actions';
      end if;
    else
      request_key := case when tg_op = 'INSERT' then new.request_id else old.request_id end;
      if exists (select 1 from public.sourcing_requests q where q.id = request_key and (q.collaboration or q.market_listing is not null)) then
        raise insufficient_privilege using message = 'Use approved collaboration actions';
      end if;
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;

-- Public availability indicates whether the verified seller currently accepts new requests.
create function public.marketplace_quote_enabled(p_listing uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from partlink_internal.marketplace_offers o
    join public.supplier_business_profiles b on b.marketplace_id = o.supplier_id
    where o.listing_id = p_listing and b.accepts_marketplace_quotes);
$$;
revoke all on function public.marketplace_quote_enabled(uuid) from public, anon, authenticated, service_role;
grant execute on function public.marketplace_quote_enabled(uuid) to anon, authenticated;

create function partlink_internal.lock_market_quote_listing(listing uuid, require_consent boolean) returns uuid
language plpgsql set search_path = '' as $$
declare seller uuid;
begin
  select b.user_id into seller from partlink_internal.marketplace_offers o
    join public.supplier_business_profiles b on b.marketplace_id = o.supplier_id
    where o.listing_id = listing and (not require_consent or b.accepts_marketplace_quotes);
  if seller is null then return null; end if;
  -- Business and role changes take these locks before clearing inventory projections.
  perform 1 from public.supplier_business_profiles where user_id = seller for share;
  perform 1 from public.account_roles where user_id = seller and role = 'supplier' for share;
  perform 1 from public.supplier_profiles where user_id = seller for share;
  perform 1 from public.supplier_inventory where listing_id = listing for share;
  return seller;
end
$$;
revoke all on function partlink_internal.lock_market_quote_listing(uuid, boolean) from public, anon, authenticated, service_role;

create function public.manage_marketplace_quote(command jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  operation text := command->>'action';
  request_key uuid;
  op_key uuid;
  revision integer;
  q public.sourcing_requests%rowtype;
  offer public.supplier_offers%rowtype;
  latest public.sourcing_quote_events%rowtype;
  listing partlink_internal.marketplace_offers%rowtype;
  seller uuid;
  buyer boolean;
  next_state text;
  occurred timestamptz;
  expires timestamptz;
  requested_by date;
  qty integer;
  unit_minor bigint;
  delivery_minor bigint;
  fulfillment text := command->>'fulfillment';
  availability text := command->>'availability';
  note text := nullif(btrim(command->>'note'), '');
  scope text := coalesce(nullif(btrim(command->>'requirements'), ''), 'Quote for the listed part.');
  terms jsonb;
  proposal jsonb;
begin
  if actor is null or (auth.jwt()->>'is_anonymous') = 'true' then raise insufficient_privilege; end if;
  if jsonb_typeof(command) is distinct from 'object' or octet_length(command::text) > 6000
    or command - array['action','requestId','operationId','version','confirmed','listingId','quantity','fulfillment',
      'requiredBy','requirements','note','currency','unitMinor','deliveryMinor','validDays','availability'] <> '{}'::jsonb
    or exists (select from unnest(array['note','requirements','requiredBy','fulfillment','currency','availability']) field
      where command ? field and jsonb_typeof(command -> field) not in ('string','null'))
    or command->'confirmed' is distinct from 'true'::jsonb
    or operation is null or operation not in ('draft','send','review','quote','counter','accept','decline','withdraw','withdraw-quote')
    or command->>'requestId' is null or command->>'operationId' is null
    or coalesce(command->>'version','') !~ '^[0-9]{1,3}$'
    or length(note) > 600 or note ~ '[[:cntrl:]]'
    or length(scope) > 1200 or scope ~ '[[:cntrl:]]'
    or coalesce(note,'') ~* '[[:alnum:]_.+-]+@[[:alnum:].-]+[.][[:alpha:]]{2,}'
    or scope ~* '[[:alnum:]_.+-]+@[[:alnum:].-]+[.][[:alpha:]]{2,}'
  then raise check_violation using message = 'Review the quotation details and confirm the action'; end if;
  request_key := (command->>'requestId')::uuid;
  op_key := (command->>'operationId')::uuid;
  revision := (command->>'version')::integer;

  if operation = 'draft' then
    if not exists (select from public.profiles where user_id = actor) then raise insufficient_privilege; end if;
    -- Serializes replays of a draft request ID before the request row exists.
    perform pg_advisory_xact_lock(hashtextextended(request_key::text, 142));
    select * into q from public.sourcing_requests where id = request_key;
    if found then
      if q.owner_id = actor and q.market_listing is not null and exists (
        select from public.sourcing_quote_events where request_id = request_key and operation_id = op_key and action = 'draft'
      ) then return request_key; end if;
      raise insufficient_privilege;
    end if;
    if revision <> 0 or coalesce(command->>'quantity','') !~ '^[1-9][0-9]{0,2}$'
      or fulfillment is null or fulfillment not in ('delivery','collection')
      or (command->>'requiredBy' is not null and command->>'requiredBy' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
    then raise check_violation; end if;
    seller := partlink_internal.lock_market_quote_listing((command->>'listingId')::uuid, true);
    if seller is null or seller = actor then raise insufficient_privilege; end if;
    select * into listing from partlink_internal.marketplace_offers where listing_id = (command->>'listingId')::uuid;
    if not found or not public.marketplace_quote_enabled(listing.listing_id) then raise insufficient_privilege; end if;
    occurred := clock_timestamp();
    requested_by := (command->>'requiredBy')::date;
    if requested_by is not null and requested_by not between (occurred at time zone 'UTC')::date
      and (occurred at time zone 'UTC')::date + 365 then raise check_violation; end if;
    insert into public.sourcing_requests (id,owner_id,manufacturer,device_model,part_number,component,scope,quantity,quote_currency,
      market_listing,market_seller,market_publication_at,market_supplier_name,market_category,market_condition,market_state,market_version,
      market_fulfillment,market_required_by,market_deadline)
    values (request_key,actor,listing.manufacturer,listing.model,listing.part_number,
      case lower(listing.category) when 'keyboard' then 'keyboard' when 'touchpad' then 'touchpad' else 'other' end,
      scope,(command->>'quantity')::integer,listing.currency,listing.listing_id,listing.supplier_id,
      (select published_at from public.supplier_inventory where listing_id = listing.listing_id),listing.supplier_name,
      listing.category,listing.condition,'draft',1,fulfillment,requested_by,
      least(occurred + interval '30 days', (requested_by + 1)::timestamp at time zone 'UTC'));
    insert into public.sourcing_quote_events values (request_key,1,op_key,'buyer','draft',occurred,null,null,null);
    return request_key;
  end if;

  select * into q from public.sourcing_requests r where r.id = request_key and r.market_listing is not null and
    (r.owner_id = actor or exists (
      select from public.sourcing_participants p join public.account_roles role on role.user_id = p.supplier_id and role.role = 'supplier'
      where p.request_id = r.id and p.supplier_id = actor
    )) for update;
  if not found then raise insufficient_privilege; end if;
  buyer := q.owner_id = actor;
  if buyer is distinct from (operation in ('send','counter','accept','withdraw')) then raise insufficient_privilege; end if;
  select * into latest from public.sourcing_quote_events where request_id = q.id and operation_id = op_key;
  if found then
    if latest.action = operation and latest.actor_side = (case when buyer then 'buyer' else 'supplier' end)
    then return q.id; end if;
    raise check_violation;
  end if;
  if q.market_version <> revision or q.market_version >= (case when operation in ('accept','decline','withdraw') then 250 else 249 end)
    or q.status in ('closed','cancelled') then raise check_violation using message = 'The quotation changed or is closed'; end if;

  select * into offer from public.supplier_offers o where o.request_id = q.id and o.offered_part is not null;
  -- Sending, quoting and accepting must refer to the same live listing identity. The buyer can still withdraw.
  if operation in ('send','quote','accept') then
    seller := partlink_internal.lock_market_quote_listing(q.market_listing, operation = 'send');
    select * into listing from partlink_internal.marketplace_offers where listing_id = q.market_listing;
    if not found or seller is null or seller = q.owner_id
      or q.market_publication_at is distinct from (select published_at from public.supplier_inventory where listing_id = q.market_listing)
      or (listing.supplier_id,listing.supplier_name,listing.manufacturer,listing.model,listing.part_number,
          listing.category,listing.condition,listing.currency) is distinct from
         (q.market_seller,q.market_supplier_name,q.manufacturer,q.device_model,q.part_number,q.market_category,q.market_condition,q.quote_currency)
      or (operation = 'send' and not public.marketplace_quote_enabled(q.market_listing))
      or (operation = 'quote' and seller <> actor)
    then raise insufficient_privilege using message = 'The selected supplier offer is no longer eligible'; end if;
  end if;

  occurred := clock_timestamp();
  if operation <> 'withdraw' and (occurred >= q.market_deadline or
    (q.market_state = 'quoted' and offer.expires_at <= occurred)) then raise check_violation using message = 'The quotation expired'; end if;

  if operation = 'send' and q.market_state = 'draft' then
    insert into public.sourcing_participants (owner_id,request_id,supplier_id) values (q.owner_id,q.id,seller);
    next_state := 'requested';
  elsif operation = 'review' and q.market_state = 'requested' then
    next_state := 'under-review';
  elsif operation = 'quote' and q.market_state in ('requested','under-review','quoted','revision-requested') then
    if coalesce(command->>'quantity','') !~ '^[1-9][0-9]{0,2}$'
      or coalesce(command->>'unitMinor','') !~ '^[1-9][0-9]{0,11}$'
      or coalesce(command->>'deliveryMinor','') !~ '^[0-9]{1,12}$'
      or coalesce(command->>'validDays','') !~ '^([1-9]|[12][0-9]|30)$'
      or availability is null or availability not in ('in-stock','backorder','out-of-stock','unknown')
      or command->>'currency' is distinct from q.quote_currency
      or fulfillment is null or fulfillment not in ('delivery','collection') or note is null
    then raise check_violation; end if;
    qty := (command->>'quantity')::integer;
    unit_minor := (command->>'unitMinor')::bigint;
    delivery_minor := (command->>'deliveryMinor')::bigint;
    if unit_minor > 900000000000 or delivery_minor > 900000000000 or (fulfillment = 'collection' and delivery_minor <> 0) then
      raise check_violation;
    end if;
    expires := least(q.market_deadline, occurred + make_interval(days => (command->>'validDays')::integer));
    insert into public.supplier_offers (owner_id, request_id, supplier_id, origin, offered_part, offered_manufacturer, supplier_label,
      availability,condition,unit_price_minor,currency,quantity,transport_minor,expires_at)
    values (q.owner_id,q.id,seller,'authenticated-supplier',q.part_number,q.manufacturer,q.market_supplier_name,
      availability,q.market_condition,unit_minor,q.quote_currency,qty,delivery_minor,expires)
    on conflict (request_id,supplier_id) where offered_part is not null do update set
      availability=excluded.availability,unit_price_minor=excluded.unit_price_minor,quantity=excluded.quantity,
      transport_minor=excluded.transport_minor,expires_at=excluded.expires_at,status='active',response='pending';
    terms := jsonb_build_object('quoteVersion',revision+1,'manufacturer',q.manufacturer,'model',q.device_model,
      'partNumber',q.part_number,'category',q.market_category,'condition',q.market_condition,'supplierName',q.market_supplier_name,
      'supplier',q.market_seller,'requestedQuantity',q.quantity,'offeredQuantity',qty,'unitMinor',unit_minor,'currency',q.quote_currency,
      'deliveryMinor',delivery_minor,'totalMinor',unit_minor*qty+delivery_minor,'validUntil',expires,
      'fulfillment',fulfillment,'deliveryTerms',note,'reportedAvailability',availability);
    note := null;
    next_state := 'quoted';
  elsif operation = 'counter' and q.market_state = 'quoted' then
    if note is null and command->>'unitMinor' is null and command->>'deliveryMinor' is null and fulfillment is null
      or (command->>'unitMinor' is not null and command->>'unitMinor' !~ '^[1-9][0-9]{0,11}$')
      or (command->>'deliveryMinor' is not null and command->>'deliveryMinor' !~ '^[0-9]{1,12}$')
      or (fulfillment is not null and fulfillment not in ('delivery','collection'))
      or command->>'currency' is distinct from q.quote_currency
    then raise check_violation; end if;
    unit_minor := (command->>'unitMinor')::bigint;
    delivery_minor := (command->>'deliveryMinor')::bigint;
    if unit_minor > 900000000000 or delivery_minor > 900000000000
      or (fulfillment = 'collection' and delivery_minor <> 0) then raise check_violation; end if;
    proposal := jsonb_strip_nulls(jsonb_build_object('currency',q.quote_currency,'unitMinor',unit_minor,
      'deliveryMinor',delivery_minor,'fulfillment',fulfillment));
    next_state := 'revision-requested';
  elsif operation = 'withdraw-quote' and q.market_state in ('quoted','revision-requested') and offer.status = 'active' then
    update public.supplier_offers set status='withdrawn' where id = offer.id;
    next_state := 'under-review';
  elsif operation = 'accept' and q.market_state = 'quoted' then
    select * into latest from public.sourcing_quote_events where request_id = q.id and version = revision and action = 'quote';
    if not found or offer.id is null or offer.supplier_id <> seller or offer.status <> 'active' or offer.response <> 'pending'
      or offer.quantity <> q.quantity or offer.availability not in ('in-stock','backorder')
      or offer.expires_at is null or offer.expires_at <= occurred
      or not exists (select from public.sourcing_participants where request_id = q.id and supplier_id = seller)
      or partlink_internal.sourcing_has_exclusion(q,offer)
    then raise check_violation using message = 'The current quotation cannot be accepted'; end if;
    terms := latest.terms;
    update public.supplier_offers set response = 'accepted' where id = offer.id;
    next_state := 'accepted';
  elsif operation = 'decline' and q.status = 'open' and note is not null then
    update public.supplier_offers set response='rejected' where id=offer.id;
    next_state := 'declined';
  elsif operation = 'withdraw' and q.status in ('draft','open') then
    update public.supplier_offers set status='withdrawn' where id=offer.id;
    next_state := 'withdrawn';
  else
    raise check_violation using message = 'This action is unavailable for the quotation status';
  end if;
  update public.sourcing_requests set market_state = next_state, market_version = revision+1,
    status = case next_state when 'accepted' then 'closed' when 'declined' then 'cancelled' when 'withdrawn' then 'cancelled' else 'open' end
    where id = q.id;
  insert into public.sourcing_quote_events values
    (q.id,revision+1,op_key,case when buyer then 'buyer' else 'supplier' end,operation,occurred,note,terms,proposal);
  return q.id;
end
$$;
revoke all on function public.manage_marketplace_quote(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.manage_marketplace_quote(jsonb) to authenticated;

-- Narrow, bounded authenticated read. No internal account IDs or invitation codes in the response.
create function public.read_marketplace_quotes(p_request uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with visible as (
    select q.*, q.owner_id = (select auth.uid()) as buyer
    from public.sourcing_requests q where q.market_listing is not null and (p_request is null or q.id = p_request)
    order by q.updated_at desc,q.id limit 60
  ), mapped as (
    select q.id, q.updated_at, jsonb_build_object('id',q.id,'buyer',q.buyer,'listing',q.market_listing,'version',q.market_version,
      'manufacturer',q.manufacturer,'model',q.device_model,'partNumber',q.part_number,'supplierName',q.market_supplier_name,
      'category',q.market_category,'condition',q.market_condition,'requirements',case when p_request is not null then q.scope end,
      'quantity',q.quantity,'currency',q.quote_currency,'fulfillment',q.market_fulfillment,'requiredBy',q.market_required_by,
      'deadline',q.market_deadline,'activityAt',recent.occurred_at,'activity',recent.action,'side',recent.actor_side,
      'state',case when q.status not in ('closed','cancelled') and (q.market_deadline <= statement_timestamp() or
        (q.market_state = 'quoted' and (recent.terms->>'validUntil')::timestamptz <= statement_timestamp()))
        then 'expired' else q.market_state end,
      'comparison',case when p_request is null and q.buyer and recent.action in ('quote','accept')
        then jsonb_build_object('offeredQuantity',recent.terms->'offeredQuantity','currency',recent.terms->'currency',
          'unitMinor',recent.terms->'unitMinor','deliveryMinor',recent.terms->'deliveryMinor','totalMinor',recent.terms->'totalMinor',
          'validUntil',recent.terms->'validUntil') end,
      'events',case when p_request is not null then (select jsonb_agg(
        jsonb_build_object('version',e.version,'side',e.actor_side,'action',e.action,'at',e.occurred_at,'note',e.note,'terms',e.terms,'proposal',e.proposal)
        order by e.version desc) from public.sourcing_quote_events e where e.request_id = q.id) end) as payload
    from visible q cross join lateral (
      select action,actor_side,terms,occurred_at from public.sourcing_quote_events e where e.request_id = q.id
      order by e.version desc limit 1
    ) recent
  )
  select coalesce(jsonb_agg(payload order by updated_at desc,id),'[]'::jsonb) from mapped;
$$;
revoke all on function public.read_marketplace_quotes(uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_marketplace_quotes(uuid) to authenticated;
