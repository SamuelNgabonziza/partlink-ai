-- Additional public fields require a fresh, supplier-authorized marketplace save.
alter table public.supplier_business_profiles add column marketplace_id uuid not null default gen_random_uuid() unique;
alter table public.supplier_inventory add column marketplace jsonb;
create index supplier_inventory_marketplace_recent on public.supplier_inventory (updated_at desc, listing_id)
  where marketplace is not null;
create index supplier_inventory_marketplace_price on public.supplier_inventory (currency, price_minor, listing_id)
  where marketplace is not null;

create function partlink_internal.clear_marketplace_projection() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.marketplace := null;
  return new;
end;
$$;
revoke all on function partlink_internal.clear_marketplace_projection() from public, anon, authenticated, service_role;
create trigger clear_marketplace_projection before update of revision on public.supplier_inventory
  for each row execute function partlink_internal.clear_marketplace_projection();

-- Persist revocation even if a business is reverified or reprovisioned in the same transaction.
create function partlink_internal.revoke_marketplace_projections() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.supplier_inventory i set marketplace = null
    from public.catalogue_imports c where c.id = i.catalogue_id and c.owner_id = old.user_id
      and i.marketplace is not null;
  return null;
end;
$$;
revoke all on function partlink_internal.revoke_marketplace_projections() from public, anon, authenticated, service_role;
create trigger revoke_marketplace_on_business_change after update on public.supplier_business_profiles
  for each row when (old.verification_status = 'verified' and new.verification_status <> 'verified')
  execute function partlink_internal.revoke_marketplace_projections();
create trigger revoke_marketplace_on_role_removal after delete on public.account_roles
  for each row when (old.role = 'supplier') execute function partlink_internal.revoke_marketplace_projections();
create trigger revoke_marketplace_on_role_change after update on public.account_roles
  for each row when (old.role = 'supplier' and new.role <> 'supplier')
  execute function partlink_internal.revoke_marketplace_projections();
create trigger revoke_marketplace_on_trading_profile_removal after delete on public.supplier_profiles
  for each row execute function partlink_internal.revoke_marketplace_projections();

create function public.save_supplier_marketplace_inventory(p_id uuid, p_revision integer, p_part jsonb, p_quantity integer,
  p_condition text, p_availability text, p_currency text, p_price_minor bigint, p_reviewed boolean,
  p_publish boolean, p_publish_authorized boolean, p_name text, p_supplier_declares_fit boolean,
  p_publish_details boolean) returns integer
language plpgsql security definer set search_path = '' as $$
declare saved integer; specifications jsonb;
begin
  saved := public.save_supplier_inventory(p_id, p_revision, p_part, p_quantity, p_condition, p_availability,
    p_currency, p_price_minor, p_reviewed, p_publish, p_publish_authorized);
  if p_publish then
    if p_publish_details is distinct from true or p_name is null or char_length(btrim(p_name)) not between 1 and 120
      or p_name ~ '[[:cntrl:]@]' or p_name ~* '(https?://|www[.])' or p_supplier_declares_fit is null
    then raise exception 'Confirm publication of the marketplace details' using errcode = '23514'; end if;
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into specifications
    from jsonb_each_text(p_part->'attributes')
    where key in ('connector','layout','voltage','dimensions','backlight','nfc','resolution','capacity','interface','revision')
      and value ~ '^[[:alnum:] .,+/_()-]{1,80}$' and value !~* '(www[.]|[0-9]{7,})';
    update public.supplier_inventory set marketplace = jsonb_build_object('name', btrim(p_name),
      'specifications', specifications, 'declares_fit', p_supplier_declares_fit)
      where catalogue_id = p_id and revision = saved;
  end if;
  return saved;
end;
$$;
revoke all on function public.save_supplier_marketplace_inventory(uuid, integer, jsonb, integer, text, text, text, bigint,
  boolean, boolean, boolean, text, boolean, boolean) from public, anon, authenticated, service_role;
grant execute on function public.save_supplier_marketplace_inventory(uuid, integer, jsonb, integer, text, text, text, bigint,
  boolean, boolean, boolean, text, boolean, boolean) to authenticated;

-- Internal view has no client grants. The public functions below are its sole new readers.
create view partlink_internal.marketplace_offers as
select i.listing_id, b.marketplace_id as supplier_id, b.business_name as supplier_name,
  b.locality, b.country_code, c.manufacturer, c.model, c.part_number, c.category,
  i.marketplace->>'name' as component_name, i.marketplace->'specifications' as specifications,
  (i.marketplace->>'declares_fit')::boolean as supplier_declares_fit, i.condition, i.availability,
  i.currency, i.price_minor, i.updated_at
from public.supplier_inventory i
join public.catalogue_imports c on c.id = i.catalogue_id and c.rights = 'original'
join public.supplier_business_profiles b on b.user_id = c.owner_id and b.verification_status = 'verified'
  and b.verified_at = i.published_verified_at
join public.account_roles r on r.user_id = c.owner_id and r.role = 'supplier' and r.assigned_at = i.published_role_at
join public.supplier_profiles s on s.user_id = c.owner_id
where i.marketplace is not null and i.published_at is not null;
revoke all on partlink_internal.marketplace_offers from public, anon, authenticated, service_role;

create function partlink_internal.marketplace_identifier(value text) returns text
language sql immutable strict set search_path = '' as $$
  select regexp_replace(lower(value collate "C"), '[^a-z0-9]', '', 'g');
$$;
revoke all on function partlink_internal.marketplace_identifier(text) from public, anon, authenticated, service_role;

create function public.find_marketplace_offers(p_filters jsonb default '{}'::jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  with input as (
    select lower(btrim(left(coalesce(p_filters->>'q',''),120))) q,
      lower(btrim(left(coalesce(p_filters->>'manufacturer',''),120))) maker,
      lower(btrim(left(coalesce(p_filters->>'model',''),120))) model,
      lower(btrim(left(coalesce(p_filters->>'component',''),120))) component,
      lower(btrim(left(coalesce(p_filters->>'category',''),120))) category,
      lower(btrim(left(coalesce(p_filters->>'location',''),120))) location,
      partlink_internal.marketplace_identifier(left(coalesce(p_filters->>'part',''),160)) part,
      p_filters->>'alternatives' = '1' alternatives,
      case when p_filters->>'currency' in ('UGX','KES','USD') then p_filters->>'currency' end currency,
      case when p_filters->>'min' ~ '^[0-9]{1,12}$' then (p_filters->>'min')::bigint end min_price,
      case when p_filters->>'max' ~ '^[0-9]{1,12}$' then (p_filters->>'max')::bigint end max_price,
      p_filters->>'condition' condition, p_filters->>'availability' availability, p_filters->>'sort' sorting,
      case when p_filters->>'page' ~ '^[0-9]{1,3}$' then greatest(1,least(200,(p_filters->>'page')::int)) else 1 end page,
      p_filters->>'supplier' supplier
    where jsonb_typeof(p_filters) = 'object' and octet_length(p_filters::text) <= 4096
  ), matches as (
    select o.*, case
      when i.part <> '' and partlink_internal.marketplace_identifier(o.part_number) = i.part then 'exact-identifier'
      when i.part <> '' then 'potential-alternative'
      when i.q <> '' and partlink_internal.marketplace_identifier(i.q) = partlink_internal.marketplace_identifier(o.part_number)
        then 'exact-identifier'
      else 'search-result' end as match,
      case when i.currency is not null and i.sorting = 'price-asc' then o.price_minor end as price_asc,
      case when i.currency is not null and i.sorting = 'price-desc' then o.price_minor end as price_desc,
      case when i.sorting is distinct from 'recent' then
        case when (i.part <> '' and partlink_internal.marketplace_identifier(o.part_number) = i.part)
          or (i.q <> '' and partlink_internal.marketplace_identifier(i.q) = partlink_internal.marketplace_identifier(o.part_number))
          then 0 when o.availability = 'in-stock' then 1 else 2 end end as relevance
    from partlink_internal.marketplace_offers o cross join input i
    where (i.supplier is null or o.supplier_id::text = i.supplier)
      and (i.maker = '' or strpos(lower(o.manufacturer),i.maker) > 0)
      and (i.model = '' or strpos(lower(o.model),i.model) > 0)
      and (i.component = '' or strpos(lower(o.component_name),i.component) > 0)
      and (i.category = '' or strpos(lower(o.category),i.category) > 0)
      and (i.location = '' or strpos(lower(concat_ws(' ',o.locality,o.country_code)),i.location) > 0)
      and (i.part = '' or partlink_internal.marketplace_identifier(o.part_number) = i.part
        or (i.alternatives and i.maker <> '' and i.model <> '' and i.category <> ''))
      and (i.q = '' or strpos(lower(concat_ws(' ',o.component_name,o.manufacturer,o.model,o.part_number,o.category)),i.q) > 0
        or (partlink_internal.marketplace_identifier(i.q) <> ''
          and partlink_internal.marketplace_identifier(o.part_number) = partlink_internal.marketplace_identifier(i.q)))
      and (i.currency is null or (o.currency = i.currency and (i.min_price is null or o.price_minor >= i.min_price)
        and (i.max_price is null or o.price_minor <= i.max_price)))
      and (i.condition is null or o.condition = i.condition)
      and (i.availability is null or o.availability = i.availability)
  ), page_rows as (
    select * from matches order by price_asc, price_desc desc, relevance, updated_at desc, listing_id
    limit 21 offset coalesce((select (page-1)*20 from input),0)
  )
  select coalesce(jsonb_agg(to_jsonb(p) - 'price_asc' - 'price_desc' - 'relevance' - 'specifications' order by
    p.price_asc, p.price_desc desc, p.relevance, p.updated_at desc, p.listing_id),'[]'::jsonb) from page_rows p;
$$;

create function public.get_marketplace_offer(p_listing uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(o) from partlink_internal.marketplace_offers o where o.listing_id = p_listing;
$$;
create function public.get_marketplace_supplier(p_supplier uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('supplier_name', o.supplier_name,'locality',o.locality,'country_code',o.country_code)
  from partlink_internal.marketplace_offers o where o.supplier_id = p_supplier limit 1;
$$;
revoke all on function public.find_marketplace_offers(jsonb), public.get_marketplace_offer(uuid), public.get_marketplace_supplier(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.find_marketplace_offers(jsonb), public.get_marketplace_offer(uuid), public.get_marketplace_supplier(uuid)
  to anon, authenticated;
