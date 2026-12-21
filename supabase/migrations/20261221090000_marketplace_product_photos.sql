-- One optimized photograph per eligible publication. A new publication has a new path.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('marketplace-photos', 'marketplace-photos', false, 786432, array['image/webp']);

create function public.marketplace_photo_path(p_listing uuid, p_owned boolean default false)
returns text language sql stable security definer set search_path = '' as $$
  select i.listing_id::text || '/' || (extract(epoch from i.published_at) * 1000000)::bigint::text || '.webp'
  from partlink_internal.marketplace_offers m
  join public.supplier_inventory i on i.listing_id = m.listing_id
  join public.catalogue_imports c on c.id = i.catalogue_id
  where m.listing_id = p_listing and (not p_owned or c.owner_id = auth.uid());
$$;

create function public.marketplace_photo_access(p_path text, p_owned boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_path ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}/[0-9]{1,20}\.webp$'
    then coalesce(public.marketplace_photo_path(split_part(p_path, '/', 1)::uuid, p_owned) = p_path, false)
    else false end;
$$;

create function public.marketplace_photo_ids(p_listings uuid[])
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct candidate), array[]::uuid[])
  from unnest(case when cardinality(p_listings) between 1 and 20 then p_listings else array[]::uuid[] end) candidate
  join storage.objects o on o.bucket_id = 'marketplace-photos'
    and o.name = public.marketplace_photo_path(candidate, false)
  where cardinality(p_listings) between 1 and 20;
$$;

revoke all on function public.marketplace_photo_path(uuid, boolean) from public, anon, authenticated, service_role;
revoke all on function public.marketplace_photo_access(text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.marketplace_photo_ids(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.marketplace_photo_path(uuid, boolean), public.marketplace_photo_access(text, boolean),
  public.marketplace_photo_ids(uuid[]) to anon, authenticated;

create policy "Read currently published marketplace photographs" on storage.objects for select to anon, authenticated
using (bucket_id = 'marketplace-photos' and public.marketplace_photo_access(name, false));

create policy "Suppliers add photographs to their published listings" on storage.objects for insert to authenticated
with check (bucket_id = 'marketplace-photos' and public.marketplace_photo_access(name, true));

create policy "Suppliers replace photographs on their published listings" on storage.objects for update to authenticated
using (bucket_id = 'marketplace-photos' and public.marketplace_photo_access(name, true))
with check (bucket_id = 'marketplace-photos' and public.marketplace_photo_access(name, true));

create policy "Suppliers remove photographs from their published listings" on storage.objects for delete to authenticated
using (bucket_id = 'marketplace-photos' and public.marketplace_photo_access(name, true));
