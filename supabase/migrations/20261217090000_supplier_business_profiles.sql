-- An application and its contact data are private, independent of the supplier sourcing role.
create table public.supplier_business_profiles (
  user_id uuid primary key default auth.uid() references public.profiles(user_id) on delete cascade,
  business_name text not null check (business_name = btrim(business_name) and char_length(business_name) between 1 and 160
    and business_name !~ '[[:cntrl:]]'),
  business_email text check (char_length(business_email) between 3 and 254
    and business_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' and business_email !~ '[[:cntrl:]]'),
  business_phone text check (business_phone = btrim(business_phone)
    and business_phone ~ '^[+]?[0-9 ().-]{7,31}$'
    and char_length(regexp_replace(business_phone, '[^0-9]', '', 'g')) between 7 and 15),
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  locality text not null check (locality = btrim(locality) and char_length(locality) between 1 and 120
    and locality !~ '[[:cntrl:]]'),
  service_areas text[] not null check (cardinality(service_areas) between 1 and 8),
  device_categories text[] not null check (cardinality(device_categories) between 1 and 6
    and device_categories <@ array['laptop', 'desktop', 'phone', 'tablet', 'console', 'other']::text[]),
  part_categories text[] not null check (cardinality(part_categories) between 1 and 8
    and part_categories <@ array['keyboard', 'touchpad', 'display', 'battery', 'charging', 'storage', 'memory', 'other']::text[]),
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'verified', 'changes_requested')),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (business_email is not null or business_phone is not null),
  check ((verification_status = 'verified') = (verified_at is not null))
);

alter table public.supplier_business_profiles enable row level security;
revoke all on public.supplier_business_profiles from public, anon, authenticated, service_role;
grant select on public.supplier_business_profiles to authenticated, service_role;
grant insert (business_name, business_email, business_phone, country_code, locality, service_areas, device_categories, part_categories),
  update (business_name, business_email, business_phone, country_code, locality, service_areas, device_categories, part_categories)
  on public.supplier_business_profiles to authenticated;
grant update (verification_status) on public.supplier_business_profiles to service_role;

create policy supplier_business_owner on public.supplier_business_profiles for all to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true')
  with check (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true');

create function partlink_internal.guard_supplier_business_profile() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if array_ndims(new.service_areas) <> 1 or array_ndims(new.device_categories) <> 1
    or array_ndims(new.part_categories) <> 1
    or exists (select 1 from unnest(new.service_areas) area where area is null or area <> btrim(area)
      or char_length(area) not between 1 and 120 or area ~ '[[:cntrl:]]')
    or (select count(distinct lower(area)) from unnest(new.service_areas) area) <> cardinality(new.service_areas)
    or (select count(distinct category) from unnest(new.device_categories) category) <> cardinality(new.device_categories)
    or (select count(distinct category) from unnest(new.part_categories) category) <> cardinality(new.part_categories)
  then
    raise exception 'Invalid supplier service areas or category selection' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    if (new.business_name, new.business_email, new.business_phone, new.country_code, new.locality,
        new.service_areas, new.device_categories, new.part_categories)
      is distinct from (old.business_name, old.business_email, old.business_phone, old.country_code, old.locality,
        old.service_areas, old.device_categories, old.part_categories)
    then
      new.verification_status := 'pending';
    end if;
    if new.verification_status = 'verified' then
      new.verified_at := coalesce(old.verified_at, statement_timestamp());
    else
      new.verified_at := null;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function partlink_internal.guard_supplier_business_profile() from public, anon, authenticated, service_role;
create trigger guard_supplier_business_profile before insert or update on public.supplier_business_profiles
  for each row execute function partlink_internal.guard_supplier_business_profile();
create trigger touch_updated_at before update on public.supplier_business_profiles
  for each row execute function partlink_internal.touch_updated_at();
