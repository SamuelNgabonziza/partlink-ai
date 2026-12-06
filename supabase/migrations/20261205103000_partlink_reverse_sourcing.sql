-- Extend the existing sourcing workflow. Earlier records retain their existing contract.
alter table public.sourcing_requests
  add column collaboration boolean not null default false,
  add column manufacturer text check (length(btrim(manufacturer)) between 1 and 160),
  add column specifications jsonb not null default '{}' check (jsonb_typeof(specifications) = 'object'
    and octet_length(specifications::text) <= 3000
    and not jsonb_path_exists(specifications, 'strict $.* ? (@.type() != "string")')),
  add column budget_minor bigint check (budget_minor between 0 and 900000000000),
  add column quote_currency text not null default 'UGX' check (quote_currency in ('UGX', 'USD', 'KES')),
  add column training boolean not null default false,
  add constraint collaboration_request_details check (not collaboration or (manufacturer is not null and quantity <= 999));

alter table public.supplier_offers
  add column offered_part text check (length(btrim(offered_part)) between 1 and 160),
  add column offered_manufacturer text check (length(btrim(offered_manufacturer)) between 1 and 160),
  add column supplier_label text check (length(btrim(supplier_label)) between 1 and 160),
  add column delivery_days integer check (delivery_days between 0 and 365),
  add column transport_minor bigint not null default 0 check (transport_minor between 0 and 900000000000),
  add column evidence_note text check (length(btrim(evidence_note)) between 1 and 400),
  add column offered_specifications jsonb not null default '{}' check (jsonb_typeof(offered_specifications) = 'object'
    and octet_length(offered_specifications::text) <= 3000),
  add column response text not null default 'pending' check (response in ('pending', 'accepted', 'rejected')),
  add constraint collaboration_offer_details check (offered_part is null or (offered_manufacturer is not null
    and supplier_label is not null and origin = 'authenticated-supplier' and quantity <= 999));

create unique index supplier_offers_collaboration_supplier on public.supplier_offers (request_id, supplier_id) where offered_part is not null;
create unique index supplier_offers_one_accepted on public.supplier_offers (request_id) where response = 'accepted';

-- The shared request and reply remain readable under the existing owner and invitation policies.
create policy request_supplier_cancelled on public.sourcing_requests for select to authenticated
  using (collaboration and status = 'cancelled' and opened_at is not null and exists (
    select 1 from public.sourcing_participants p where (p.owner_id, p.request_id) = (sourcing_requests.owner_id, sourcing_requests.id)
      and p.supplier_id = (select auth.uid())
      and exists (select 1 from public.account_roles r where r.user_id = (select auth.uid()) and r.role = 'supplier')
  ));

drop policy offer_supplier_read on public.supplier_offers;
create policy offer_supplier_read on public.supplier_offers for select to authenticated
  using (origin = 'authenticated-supplier' and supplier_id = (select auth.uid())
    and exists (select 1 from public.account_roles r where r.user_id = (select auth.uid()) and r.role = 'supplier')
    and exists (select 1 from public.sourcing_requests q
      where (q.owner_id, q.id) = (supplier_offers.owner_id, supplier_offers.request_id)
      and (q.status in ('open', 'closed') or (q.collaboration and q.status = 'cancelled'))));

-- Direct grants from Phase 5 remain valid for legacy rows. Collaboration mutations must pass the RPC.
create function partlink_internal.guard_collaboration_write() returns trigger
language plpgsql set search_path = '' as $$
declare request_key uuid;
begin
  if current_user in ('authenticated', 'anon', 'service_role') then
    if tg_table_name = 'sourcing_requests' then
      if (tg_op <> 'DELETE' and new.collaboration) or (tg_op <> 'INSERT' and old.collaboration) then
        raise insufficient_privilege using message = 'Use approved request actions';
      end if;
    else
      request_key := case when tg_op = 'INSERT' then new.request_id else old.request_id end;
      if exists (select 1 from public.sourcing_requests q where q.id = request_key and q.collaboration) then
        raise insufficient_privilege using message = 'Use approved collaboration actions';
      end if;
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;
revoke all on function partlink_internal.guard_collaboration_write() from public, anon, authenticated, service_role;
create trigger guard_collaboration_request before insert or update or delete on public.sourcing_requests
  for each row execute function partlink_internal.guard_collaboration_write();
create trigger guard_collaboration_invitation before insert or update or delete on public.sourcing_participants
  for each row execute function partlink_internal.guard_collaboration_write();
create trigger guard_collaboration_offer before insert or update or delete on public.supplier_offers
  for each row execute function partlink_internal.guard_collaboration_write();

-- Defense in depth for direct RPC callers. This evaluates only applicable reviewed exclusions.
-- The application engine still owns fit verdicts, explanations and candidate ranking.
create function partlink_internal.sourcing_identity(raw_value text) returns text
language sql immutable strict set search_path = ''
return lower(btrim(regexp_replace(normalize(raw_value, NFKC),
  U&'[\0009-\000D\0020\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]+', ' ', 'g')));
revoke all on function partlink_internal.sourcing_identity(text) from public, anon, authenticated, service_role;

create function partlink_internal.sourcing_has_exclusion(q public.sourcing_requests, o public.supplier_offers)
returns boolean language sql stable set search_path = '' as $$
  with training_rules(model_names, manufacturer, part, component, excludes_on_match, needed) as (values
    (array['arcfield a14','a14-100','arcbook a14','a14'], 'arcfield', 'ax-k14-101', 'keyboard', false, '{"layout":"us"}'::jsonb),
    (array['arcfield a14','a14-100','arcbook a14','a14'], 'arcfield', 'ax-t14-201', 'touchpad', false, '{"connector":"wide"}'::jsonb),
    (array['arcfield a14','a14-100','arcbook a14','a14'], 'arcfield', 'ax-t14-202', 'touchpad', false, '{"connector":"narrow"}'::jsonb),
    (array['arcfield a14','a14-100','arcbook a14','a14'], 'arcfield', 'ax-t14-299', 'touchpad', true, '{"connector":"wide"}'::jsonb),
    (array['arcfield x16','x16-530','x16'], 'arcfield', 'ax-k16-401', 'keyboard', false,
      '{"hardware-revision":"A","connector":"32-pin","width-mm":"280","layout":"us","backlight":"present","voltage":"3.3 V"}'::jsonb),
    (array['arcfield x16','x16-530','x16'], 'arcfield', 'ax-k16-402', 'keyboard', false,
      '{"hardware-revision":"B","connector":"32-pin","width-mm":"280","layout":"us","backlight":"present","voltage":"3.3 V"}'::jsonb)
  ), published_rules as (
    select a->>'effect' = 'mismatch' as excludes_on_match,
      (select coalesce(jsonb_object_agg(c->>'fieldId', c->>'value'), '{}'::jsonb) from jsonb_array_elements(v->'conditions') c) as needed
    from public.catalogue_releases release
    cross join lateral jsonb_array_elements(release.snapshot->'assertions') a
    join lateral jsonb_array_elements(release.snapshot->'variants') v on v->>'id' = a->>'variantId'
    join lateral jsonb_array_elements(release.snapshot->'models') m on m->>'id' = v->>'modelId'
    join lateral jsonb_array_elements(release.snapshot->'families') f on f->>'id' = m->>'familyId'
    join lateral jsonb_array_elements(release.snapshot->'manufacturers') maker on maker->>'id' = f->>'manufacturerId'
    join lateral jsonb_array_elements(release.snapshot->'parts') p on p->>'id' = a->>'partId' and p->>'manufacturerId' = maker->>'id'
    join lateral jsonb_array_elements(release.snapshot->'components') k on k->>'id' = p->>'componentId'
    where not q.training and release.retired_at is null and k->>'category' = q.component
      and partlink_internal.sourcing_identity(maker->>'name') = partlink_internal.sourcing_identity(o.offered_manufacturer)
      and partlink_internal.sourcing_identity(p->>'partNumber') = partlink_internal.sourcing_identity(o.offered_part)
      and (partlink_internal.sourcing_identity(m->>'name') = partlink_internal.sourcing_identity(q.device_model) or exists (
        select 1 from jsonb_array_elements_text(m->'aliases') alias
        where partlink_internal.sourcing_identity(alias) = partlink_internal.sourcing_identity(q.device_model)))
      and a->'verification'->>'status' = 'verified'
      and (a->'verification'->>'verifiedOn')::date <= (statement_timestamp() at time zone 'UTC')::date
      and coalesce((a->'verification'->>'reviewBy')::date, 'infinity'::date) >= (statement_timestamp() at time zone 'UTC')::date
      and (a->>'effect' = 'mismatch' or a->>'outsideScope' = 'mismatch')
  ), exclusions as (
    select r.excludes_on_match, r.needed from training_rules r where q.training and r.component = q.component
      and partlink_internal.sourcing_identity(q.device_model) = any(r.model_names)
      and partlink_internal.sourcing_identity(o.offered_manufacturer) = r.manufacturer
      and partlink_internal.sourcing_identity(o.offered_part) = r.part
    union all select * from published_rules
  )
  select exists (select 1 from exclusions r where
    (r.excludes_on_match and q.specifications @> r.needed) or (not r.excludes_on_match and exists (
      select 1 from jsonb_each_text(r.needed) n where q.specifications ? n.key and q.specifications->>n.key <> n.value)))
    or exists (select 1 from jsonb_each_text(o.offered_specifications) s where lower(q.specifications->>s.key) <> lower(s.value));
$$;
revoke all on function partlink_internal.sourcing_has_exclusion(public.sourcing_requests, public.supplier_offers)
  from public, anon, authenticated, service_role;

-- A single request lock serializes invitation changes, offer revisions and acceptance.
-- The application derives fit from independently reviewed catalogue data. A reply only records commercial terms.
create function public.manage_sourcing(command jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  action text := command->>'action';
  request_key uuid := (command->>'requestId')::uuid;
  invitee uuid;
  q public.sourcing_requests%rowtype;
  offer public.supplier_offers%rowtype;
  item public.catalogue_imports%rowtype;
  supplier_name text;
  expires timestamptz;
  shared_fields jsonb := coalesce(command->'sharedFields', '[]'::jsonb);
begin
  if actor is null or (auth.jwt()->>'is_anonymous') = 'true' then raise insufficient_privilege; end if;
  if jsonb_typeof(command) is distinct from 'object' or octet_length(command::text) > 8000
     or command->'confirmed' is distinct from 'true'::jsonb or request_key is null then
    raise check_violation using message = 'Confirm the sourcing action';
  end if;

  if action = 'create' then
    if not exists (select 1 from public.account_roles r where r.user_id = actor and r.role = 'technician') then raise insufficient_privilege; end if;
    insert into public.sourcing_requests (id, owner_id, manufacturer, device_model, part_number, component, scope,
      fulfillment_area, quantity, specifications, budget_minor, quote_currency, training, collaboration)
    values (request_key, actor, command->>'manufacturer', command->>'model', nullif(command->>'partNumber', ''),
      command->>'component', command->>'scope', nullif(command->>'location',''), (command->>'quantity')::integer,
      coalesce(command->'specifications','{}'::jsonb), (command->>'budgetMinor')::bigint,
      command->>'currency', coalesce((command->>'training')::boolean, false), true)
    on conflict (id) do nothing;
    if not exists (select 1 from public.sourcing_requests r where r.id = request_key and r.owner_id = actor and r.collaboration) then raise insufficient_privilege; end if;
    return request_key;
  end if;

  select * into q from public.sourcing_requests r where r.id = request_key and r.collaboration and (
    (action in ('submit','withdraw-offer') and exists (select 1 from public.sourcing_participants p
      join public.account_roles role on role.user_id = p.supplier_id and role.role = 'supplier'
      where p.request_id = r.id and p.supplier_id = actor))
    or (action in ('invite','revoke','cancel','accept','reject') and r.owner_id = actor and exists (
      select 1 from public.account_roles role where role.user_id = actor and role.role = 'technician'))
  ) for update;
  if not found then raise insufficient_privilege; end if;

  if action in ('submit','withdraw-offer') then
    if q.status <> 'open' or not exists (select 1 from public.account_roles r where r.user_id = actor and r.role = 'supplier')
       or not exists (select 1 from public.sourcing_participants p where p.request_id = q.id and p.supplier_id = actor) then
      raise insufficient_privilege;
    end if;
    select * into offer from public.supplier_offers o where o.request_id = q.id and o.supplier_id = actor and o.offered_part is not null;
    if offer.id is not null and ((command->>'version')::timestamptz is distinct from offer.updated_at or offer.response <> 'pending') then
      raise check_violation using message = 'This offer changed. Refresh the request.';
    end if;
    if action = 'withdraw-offer' then
      if offer.id is null or offer.status <> 'active' then raise insufficient_privilege; end if;
      update public.supplier_offers set status = 'withdrawn' where id = offer.id;
      return q.id;
    end if;
    select * into item from public.catalogue_imports i where i.id = (command->>'catalogueId')::uuid and i.owner_id = actor;
    if not found or q.training is distinct from (item.rights = 'synthetic') or not (
      item.category = q.component or item.category like q.component || ' %') then
      raise check_violation using message = 'Choose an authorized catalogue record for this request';
    end if;
    if jsonb_typeof(shared_fields) is distinct from 'array' then raise check_violation; end if;
    if jsonb_array_length(shared_fields) > 9 or exists (select 1 from jsonb_array_elements_text(shared_fields) field
      where field is null or field not in ('hardware-revision','connector','width-mm','height-mm','layout','backlight','voltage','current','power')
        or not (q.specifications ? field and item.attributes ? field)) then
      raise check_violation using message = 'Select only permitted specifications from the chosen part';
    end if;
    if (command->>'validDays') is null or not (command->>'validDays')::integer between 1 and 30 then raise check_violation; end if;
    expires := statement_timestamp() + make_interval(days => (command->>'validDays')::integer);
    select s.trading_name into supplier_name from public.supplier_profiles s where s.user_id = actor;
    insert into public.supplier_offers (owner_id, request_id, supplier_id, origin, offered_part, offered_manufacturer,
      supplier_label, availability, condition, unit_price_minor, currency, quantity, transport_minor, delivery_days, expires_at,
      evidence_note, offered_specifications)
    values (q.owner_id, q.id, actor, 'authenticated-supplier', item.part_number, item.manufacturer, supplier_name,
      command->>'availability', command->>'condition', (command->>'unitMinor')::bigint, q.quote_currency, (command->>'quantity')::integer,
      (command->>'transportMinor')::bigint, (command->>'deliveryDays')::integer, expires, nullif(command->>'evidenceNote',''),
      (select coalesce(jsonb_object_agg(a.key, a.value), '{}'::jsonb) from jsonb_each(item.attributes) a where shared_fields ? a.key))
    on conflict (request_id, supplier_id) where offered_part is not null do update set
      offered_part = excluded.offered_part, offered_manufacturer = excluded.offered_manufacturer, supplier_label = excluded.supplier_label,
      availability = excluded.availability, condition = excluded.condition, unit_price_minor = excluded.unit_price_minor,
      quantity = excluded.quantity, transport_minor = excluded.transport_minor, delivery_days = excluded.delivery_days,
      expires_at = excluded.expires_at, evidence_note = excluded.evidence_note, offered_specifications = excluded.offered_specifications, status = 'active';
    return q.id;
  end if;

  if q.owner_id <> actor or not exists (select 1 from public.account_roles r where r.user_id = actor and r.role = 'technician') then
    raise insufficient_privilege;
  end if;
  if action = 'invite' and q.status in ('draft','open') then
    invitee := (command->>'supplierId')::uuid;
    if invitee = actor or not exists (select 1 from public.supplier_profiles s join public.account_roles r on r.user_id = s.user_id
        where s.user_id = invitee and r.role = 'supplier') then raise insufficient_privilege; end if;
    if (select count(*) from public.sourcing_participants p where p.request_id = q.id) >= 15 and not exists (
      select 1 from public.sourcing_participants p where p.request_id = q.id and p.supplier_id = invitee) then raise check_violation; end if;
    insert into public.sourcing_participants (owner_id, request_id, supplier_id) values (actor, q.id, invitee) on conflict do nothing;
    if q.status = 'draft' then update public.sourcing_requests set status = 'open' where id = q.id; end if;
  elsif action = 'revoke' then
    invitee := (command->>'supplierId')::uuid;
    delete from public.sourcing_participants p where p.request_id = q.id and p.supplier_id = invitee;
    if q.status = 'open' then update public.supplier_offers set status = 'withdrawn'
      where request_id = q.id and supplier_id = invitee and response = 'pending'; end if;
  elsif action = 'cancel' and q.status in ('draft','open') then
    update public.sourcing_requests set status = 'cancelled' where id = q.id;
  elsif action in ('accept','reject') and q.status = 'open' then
    select * into offer from public.supplier_offers o where o.id = (command->>'offerId')::uuid and o.request_id = q.id
      and o.offered_part is not null and o.status = 'active' and o.response = 'pending';
    if not found or offer.updated_at is distinct from (command->>'version')::timestamptz then raise check_violation; end if;
    if action = 'accept' and (offer.expires_at is null or offer.expires_at <= statement_timestamp()
        or offer.availability = 'out-of-stock' or offer.quantity < q.quantity
        or partlink_internal.sourcing_has_exclusion(q, offer)
        or not exists (select 1 from public.sourcing_participants p join public.account_roles r on r.user_id = p.supplier_id
          where p.request_id = q.id and p.supplier_id = offer.supplier_id and r.role = 'supplier')) then raise check_violation; end if;
    update public.supplier_offers set response = case when action = 'accept' then 'accepted' else 'rejected' end where id = offer.id;
    if action = 'accept' then update public.sourcing_requests set status = 'closed' where id = q.id; end if;
  else
    raise check_violation using message = 'This action is unavailable for the request status';
  end if;
  return q.id;
end
$$;
revoke all on function public.manage_sourcing(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.manage_sourcing(jsonb) to authenticated;
