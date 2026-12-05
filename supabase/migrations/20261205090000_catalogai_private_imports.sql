-- Reviewed supplier and technician imports. This table has no publication path
-- and cannot add to the reviewed compatibility assertions or sourcing offers.
create table public.catalogue_imports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  manufacturer text not null check (char_length(manufacturer) between 1 and 160),
  model text not null check (char_length(model) between 1 and 160),
  part_number text not null check (char_length(part_number) between 1 and 160),
  category text not null check (char_length(category) between 1 and 160),
  attributes jsonb not null check (jsonb_typeof(attributes) = 'object' and octet_length(attributes::text) <= 3000
    and not jsonb_path_exists(attributes, 'strict $.* ? (@.type() != "string")')),
  price text check (price is null or price ~ '^[0-9]{1,9}(\.[0-9]{1,4})?$'),
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  availability text check (availability is null or char_length(availability) between 1 and 160),
  source_reference text check (source_reference is null or char_length(source_reference) between 1 and 160),
  source_label text not null check (char_length(source_label) between 1 and 160),
  rights text not null check (rights in ('synthetic', 'original', 'licensed', 'permission')),
  original_row jsonb not null check (
    jsonb_typeof(original_row) = 'object' and octet_length(original_row::text) <= 42000
    and case when jsonb_typeof(original_row->'headings') = 'array'
      and jsonb_typeof(original_row->'cells') = 'array' and jsonb_typeof(original_row->'line') = 'number' then
      original_row->>'line' ~ '^[1-9][0-9]{0,4}$'
      and jsonb_array_length(original_row->'headings') between 1 and 24
      and jsonb_array_length(original_row->'headings') = jsonb_array_length(original_row->'cells')
      and not jsonb_path_exists(original_row, 'strict $.headings[*] ? (@.type() != "string")')
      and not jsonb_path_exists(original_row, 'strict $.cells[*] ? (@.type() != "string")')
    else false end
  ),
  created_at timestamptz not null default statement_timestamp(),
  check (price is null or currency is not null),
  check (manufacturer collate "C" ~ '[A-Za-z0-9]' and model collate "C" ~ '[A-Za-z0-9]'
    and part_number collate "C" ~ '[A-Za-z0-9]' and category ~ '[^[:space:]]' and source_label ~ '[^[:space:]]')
);

create index catalogue_imports_owner_list on public.catalogue_imports (owner_id, id);
create unique index catalogue_imports_owner_identity on public.catalogue_imports (
  owner_id,
  regexp_replace(translate(manufacturer, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') collate "C", '[^a-z0-9]', '', 'g'),
  regexp_replace(translate(model, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') collate "C", '[^a-z0-9]', '', 'g'),
  regexp_replace(translate(part_number, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') collate "C", '[^a-z0-9]', '', 'g')
);

alter table public.catalogue_imports enable row level security;
revoke all on public.catalogue_imports from public, anon, authenticated, service_role;
grant select on public.catalogue_imports to authenticated;
grant insert (manufacturer, model, part_number, category, attributes, price, currency,
  availability, source_reference, source_label, rights, original_row) on public.catalogue_imports to authenticated;
create policy catalogue_imports_owner_select on public.catalogue_imports for select to authenticated
  using (owner_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true');
create policy catalogue_imports_owner_insert on public.catalogue_imports for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true');
