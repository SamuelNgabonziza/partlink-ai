-- Phase: Marketplace products for consumer catalog
-- Run this in Supabase SQL Editor as postgres role

do $$
begin
  if current_user <> 'postgres' then
    raise exception 'PartLink migrations must run as postgres';
  end if;
end
$$;

create schema if not exists partlink_marketplace;
revoke all on schema partlink_marketplace from public, anon, authenticated, service_role;

-- Supplier product listings (published by verified suppliers, discoverable by consumers)
create table partlink_marketplace.supplier_products (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null,
  -- Core product identity
  manufacturer text not null check (length(trim(manufacturer)) between 1 and 120),
  model text not null check (length(trim(model)) between 1 and 240),
  part_number text not null check (length(trim(part_number)) between 1 and 120),
  name text not null check (length(trim(name)) between 1 and 240),
  category text not null check (category in ('keyboard', 'touchpad', 'screen', 'battery', 'motherboard', 'charger', 'other')),
  -- Specifications (key-value pairs)
  specifications jsonb not null default '{}',
  -- Commercial fields
  condition text not null check (condition in ('new', 'used', 'refurbished', 'unspecified')),
  unit_price_minor bigint not null check (unit_price_minor between 0 and 900000000000),
  currency text not null default 'UGX' check (currency ~ '^[A-Z]{3}$'),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  availability text not null default 'in-stock' check (availability in ('in-stock', 'out-of-stock', 'backorder', 'pre-order')),
  -- Media
  image_urls text[] not null default '{}',
  -- Status
  status text not null default 'published' check (status in ('draft', 'published', 'withdrawn', 'rejected')),
  published_at timestamptz,
  -- Timestamps
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Foreign key to supplier profile (supplier must have an existing supplier_profiles row)
  foreign key (supplier_id) references public.supplier_profiles(user_id) on delete cascade
);

create index supplier_products_supplier on partlink_marketplace.supplier_products (supplier_id, created_at desc, id);
create index supplier_products_status on partlink_marketplace.supplier_products (status) where status = 'published';
create index supplier_products_category on partlink_marketplace.supplier_products (category) where status = 'published';
create index supplier_products_manufacturer_model on partlink_marketplace.supplier_products (manufacturer, model) where status = 'published';
create index supplier_products_part_number on partlink_marketplace.supplier_products (part_number) where status = 'published';
create index supplier_products_price on partlink_marketplace.supplier_products (unit_price_minor, currency) where status = 'published';

-- RLS: Suppliers manage their own products; Consumers read published products
alter table partlink_marketplace.supplier_products enable row level security;
revoke all on partlink_marketplace.supplier_products from public, anon, authenticated, service_role;
grant select, insert, update, delete on partlink_marketplace.supplier_products to authenticated;

-- Supplier policy: Can manage their own products (must have supplier_profiles row)
create policy supplier_own_products on partlink_marketplace.supplier_products
  as permissive for all to authenticated
  using (
    supplier_id = auth.uid()
    and (select auth.jwt()->>'is_anonymous') is distinct from 'true'
    and exists (
      select 1 from public.supplier_profiles sp where sp.user_id = auth.uid()
    )
  )
  with check (
    supplier_id = auth.uid()
    and (select auth.jwt()->>'is_anonymous') is distinct from 'true'
    and exists (
      select 1 from public.supplier_profiles sp where sp.user_id = auth.uid()
    )
  );

-- Consumer policy: Can read published products
create policy consumer_read_published on partlink_marketplace.supplier_products
  as permissive for select to authenticated
  using (
    status = 'published'
    and availability = 'in-stock'
    and stock_quantity > 0
  );

-- Anonymous read (public catalog discovery)
grant select on partlink_marketplace.supplier_products to anon;
create policy anon_read_published on partlink_marketplace.supplier_products
  as permissive for select to anon
  using (
    status = 'published'
    and availability = 'in-stock'
    and stock_quantity > 0
  );

-- Updated at trigger
create or replace function partlink_marketplace.set_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end
$$;

create trigger supplier_products_updated_at
  before update on partlink_marketplace.supplier_products
  for each row execute function partlink_marketplace.set_updated_at();

-- Storage bucket for product images
-- Run this separately in Supabase Storage UI if needed:
-- INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
-- VALUES ('product-images', 'product-images', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']);