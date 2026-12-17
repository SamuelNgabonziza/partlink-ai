begin;

create function pg_temp.inventory_check(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Inventory check failed: %', label; end if;
end
$$;
create function pg_temp.inventory_error(command text, expected text) returns void language plpgsql as $$
begin
  begin execute command;
  exception when others then
    if sqlstate = expected then return; end if;
    raise;
  end;
  raise exception 'Expected inventory SQLSTATE %', expected;
end
$$;

-- These local fixtures represent hypothetical owners and original-publication rights.
insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000001211'), ('00000000-0000-4000-8000-000000001212');
insert into public.profiles(user_id,display_name) values
  ('00000000-0000-4000-8000-000000001211','Synthetic supplier'),
  ('00000000-0000-4000-8000-000000001212','Synthetic other');
insert into public.account_roles(user_id,role) values ('00000000-0000-4000-8000-000000001211','supplier');
insert into public.supplier_profiles(user_id,trading_name) values ('00000000-0000-4000-8000-000000001211','Synthetic private trading name');
insert into public.supplier_business_profiles
  (user_id,business_name,business_email,country_code,locality,service_areas,device_categories,part_categories)
  values ('00000000-0000-4000-8000-000000001211','Synthetic private business','private@example.invalid','UG','Kampala',
    array['Kampala'],array['laptop'],array['keyboard']),
    ('00000000-0000-4000-8000-000000001212','Synthetic other','other@example.invalid','UG','Kampala',
    array['Kampala'],array['laptop'],array['keyboard']);
insert into public.catalogue_imports (id,owner_id,manufacturer,model,part_number,category,attributes,rights,source_label,original_row)
values ('00000000-0000-4000-8000-000000001215','00000000-0000-4000-8000-000000001211','Synthetic Maker','Synthetic model','INV-1','keyboard',
  '{"layout":"us"}','original','Private source','{"line":1,"headings":["part"],"cells":["original"]}'),
('00000000-0000-4000-8000-000000001216','00000000-0000-4000-8000-000000001211','Synthetic Maker','Synthetic model','INV-2','keyboard',
  '{}','permission','Private-only rights','{"line":2,"headings":["part"],"cells":["original"]}');

create function pg_temp.save_inv(rev integer, stock integer, pennies bigint, requested_public boolean,
    number text default 'INV-1', identity uuid default '00000000-0000-4000-8000-000000001215') returns integer
language sql as $$
  select public.save_supplier_inventory(identity, rev, jsonb_build_object('manufacturer','Synthetic Maker','model','Synthetic model',
    'partNumber',number,'category','keyboard','attributes',jsonb_build_object('layout','us')),
    stock,'new','in-stock','KES',pennies,true,requested_public,true)
$$;

set local role anon;
select pg_temp.inventory_error($q$select * from public.supplier_inventory$q$,'42501');
select pg_temp.inventory_error($q$select pg_temp.save_inv(0,2,2010,false)$q$,'42501');
select pg_temp.inventory_check(not exists(select from public.list_public_supplier_offers()),'anonymous listing starts empty');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001211","is_anonymous":true}',true);
select pg_temp.inventory_error($q$select pg_temp.save_inv(0,2,2010,false)$q$,'42501');
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001211","is_anonymous":false}',true);
select pg_temp.inventory_check((public.list_supplier_inventory('','all',1)->'summary'->>'total')::int=2,'existing reviewed catalogue is reused');
select pg_temp.inventory_error($q$select pg_temp.save_inv(0,2,2010,true)$q$,'42501');
select pg_temp.inventory_error($q$select pg_temp.save_inv(0,-1,2010,false)$q$,'23514');
select pg_temp.inventory_error($q$select pg_temp.save_inv(0,2,0,false)$q$,'23514');
select pg_temp.inventory_error($q$select pg_temp.save_inv(0,2,2010,false,'INV2')$q$,'23505');
select pg_temp.inventory_check(pg_temp.save_inv(0,2,2010,false)=1,'private stock save');
select pg_temp.inventory_error($q$select pg_temp.save_inv(0,3,2010,false)$q$,'40001');
select pg_temp.inventory_check((public.list_supplier_inventory('inv-1','low',1)->>'totalFound')::int=1,'search and low-stock rollup');
select pg_temp.inventory_check(not exists(select from public.list_public_supplier_offers()),'private stock does not publish');

select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001212","is_anonymous":false}',true);
select pg_temp.inventory_check(not exists(select from public.supplier_inventory_rows),'other owner sees no inventory rows');
select pg_temp.inventory_error($q$select pg_temp.save_inv(1,2,2010,false)$q$,'42501');
reset role;

set local role service_role;
update public.supplier_business_profiles set verification_status='verified' where user_id='00000000-0000-4000-8000-000000001211';
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001211","is_anonymous":false}',true);
select pg_temp.inventory_error($q$select pg_temp.save_inv(0,2,2010,true,'INV-2','00000000-0000-4000-8000-000000001216')$q$,'42501');
select pg_temp.inventory_check(pg_temp.save_inv(1,2,2010,true)=2,'explicit publication for verified original item');
reset role;
set local role anon;
select pg_temp.inventory_check((select to_jsonb(o) - array['listing_id','manufacturer','model','part_number','category',
  'condition','availability','currency','price_minor'] = '{}'::jsonb and price_minor = 2010 and currency = 'KES'
  from public.list_public_supplier_offers() o),'public offer uses an allowlisted projection and preserves currency');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001211","is_anonymous":false}',true);
select pg_temp.inventory_check(pg_temp.save_inv(2,2,2010,false)=3,'explicit unpublish');
select pg_temp.inventory_check(not exists(select from public.list_public_supplier_offers()),'withdrawn offer disappears');
select pg_temp.inventory_check(pg_temp.save_inv(3,2,2010,true)=4,'fresh publication');
update public.supplier_business_profiles set locality='Entebbe';
select pg_temp.inventory_check(not exists(select from public.list_public_supplier_offers()),'business edits revoke effective publication');
reset role;
set local role service_role;
update public.supplier_business_profiles set verification_status='verified' where user_id='00000000-0000-4000-8000-000000001211';
reset role;
-- Across real requests the timestamps differ. In this transaction, do not assume the server clock resolution.
select pg_temp.inventory_check((select original_row->'cells'->>0 = 'original' from public.catalogue_imports
  where id='00000000-0000-4000-8000-000000001215'),'inventory editing preserves the imported source');

insert into public.catalogue_imports (owner_id,manufacturer,model,part_number,category,attributes,rights,source_label,original_row)
select '00000000-0000-4000-8000-000000001212'::uuid,'Synthetic Maker','Pagination fixture','PAGE-'||n,'keyboard',
  '{}','synthetic','Local pagination test','{"line":1,"headings":["part"],"cells":["example"]}'
from generate_series(1,21) n;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001212","is_anonymous":false}',true);
select pg_temp.inventory_check(
  jsonb_array_length(public.list_supplier_inventory('pagination','unavailable',1)->'rows') = 20
  and jsonb_array_length(public.list_supplier_inventory('pagination','unavailable',2)->'rows') = 1
  and (public.list_supplier_inventory('pagination','unavailable',2)->>'totalFound')::int = 21,
  'search and stock filters paginate at 20 records without changing the total');
reset role;

select 'ok 1 - Phase 12B stock, isolation and public projection' as result;
rollback;
