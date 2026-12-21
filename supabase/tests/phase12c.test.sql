begin;
create function pg_temp.market_check(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'Marketplace check failed: %', label; end if; end
$$;
create function pg_temp.market_denied(command text, expected text) returns void language plpgsql as $$
begin
  begin execute command; exception when others then if sqlstate = expected then return; end if; raise; end;
  raise exception 'Expected SQLSTATE %', expected;
end
$$;

-- Disposable synthetic fixtures. The original-rights flag simulates supplier consent locally.
insert into auth.users values ('00000000-0000-4000-8000-000000001301'), ('00000000-0000-4000-8000-000000001302');
insert into public.profiles(user_id,display_name) select id,'Synthetic Marketplace Account' from auth.users where id::text like '%00130_';
insert into public.account_roles(user_id,role) values ('00000000-0000-4000-8000-000000001301','supplier');
insert into public.supplier_profiles(user_id,trading_name) values ('00000000-0000-4000-8000-000000001301','Private trading label');
insert into public.supplier_business_profiles (user_id,business_name,business_email,country_code,locality,service_areas,device_categories,part_categories)
values ('00000000-0000-4000-8000-000000001301','Synthetic Market Parts','private@example.invalid','UG','Kampala',
  '{Private service area}','{laptop}','{keyboard}');
insert into public.catalogue_imports (id,owner_id,manufacturer,model,part_number,category,attributes,rights,source_label,original_row)
select ('00000000-0000-4000-8000-0000000013' || lpad(n::text,2,'0'))::uuid,
  '00000000-0000-4000-8000-000000001301','Synthetic Maker','Lab L14','LAB-'||n,'keyboard','{}',
  case when n=14 then 'synthetic' else 'original' end,'Confidential source',
  '{"line":1,"headings":["private"],"cells":["internal cost"]}'
from generate_series(10,36) n;

create function pg_temp.market_save(n integer, expected integer, currency text, publish boolean, consent boolean) returns integer
language sql as $$
  select public.save_supplier_marketplace_inventory(('00000000-0000-4000-8000-0000000013'||lpad(n::text,2,'0'))::uuid,
    expected, jsonb_build_object('manufacturer','Synthetic Maker','model','Lab L14','partNumber','LAB-'||n,'category','keyboard',
    'attributes','{"connector":"wide","private_notes":"internal cost","voltage":"private@example.invalid"}'::jsonb),
    7,'used','in-stock',currency,1000+n,true,publish,true,'Synthetic replaceable keyboard',n=10,consent);
$$;

set local role anon;
select pg_temp.market_denied('select * from partlink_internal.marketplace_offers','42501');
select pg_temp.market_denied('select * from public.supplier_inventory','42501');
select pg_temp.market_denied('select pg_temp.market_save(10,0,''KES'',true,true)','42501');
select pg_temp.market_check(public.find_marketplace_offers() = '[]','initial anonymous marketplace empty');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001301","is_anonymous":false}',true);
select pg_temp.market_denied('select pg_temp.market_save(10,0,''KES'',true,true)','42501');
select pg_temp.market_check(pg_temp.market_save(12,0,'KES',false,false)=1,'private save remains possible');
reset role;

set local role service_role;
update public.supplier_business_profiles set verification_status = 'verified' where user_id='00000000-0000-4000-8000-000000001301';
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001302","is_anonymous":false}',true);
select pg_temp.market_denied('select pg_temp.market_save(10,0,''KES'',true,true)','42501');
select pg_temp.market_check(not exists(select from public.supplier_inventory),'other owner cannot read stock');
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001301","is_anonymous":false}',true);
select pg_temp.market_denied('select pg_temp.market_save(10,0,''KES'',true,false)','23514');
select pg_temp.market_denied('select pg_temp.market_save(14,0,''KES'',true,true)','42501');
select pg_temp.market_check(pg_temp.market_save(10,0,'KES',true,true)=1,'failed consent rolled back stock write');
select pg_temp.market_check(pg_temp.market_save(11,0,'USD',true,true)=1,'separate currency recorded');
select pg_temp.market_check(pg_temp.market_save(13,0,'UGX',true,true)=1,'separate currency recorded');
select pg_temp.market_check(pg_temp.market_save(n,0,'KES',true,true)=1,'populate page fixture') from generate_series(15,36) n;
reset role;

select set_config('partlink.test_market_listing',(select i.listing_id::text from public.supplier_inventory i
  join public.catalogue_imports c on c.id=i.catalogue_id where c.part_number='LAB-10'),true);
select set_config('partlink.test_market_supplier',(select marketplace_id::text from public.supplier_business_profiles
  where user_id='00000000-0000-4000-8000-000000001301'),true);
select set_config('partlink.test_private_listing',(select i.listing_id::text from public.supplier_inventory i
  join public.catalogue_imports c on c.id=i.catalogue_id where c.part_number='LAB-12'),true);

select set_config('partlink.test_photo_path', public.marketplace_photo_path(current_setting('partlink.test_market_listing')::uuid, false), true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001302","is_anonymous":false}',true);
select pg_temp.market_denied('insert into storage.objects values (''marketplace-photos'', current_setting(''partlink.test_photo_path''))','42501');
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001301","is_anonymous":false}',true);
select pg_temp.market_check(public.marketplace_photo_path(current_setting('partlink.test_private_listing')::uuid,true) is null,'private listing cannot attach a public photo');
insert into storage.objects values ('marketplace-photos', current_setting('partlink.test_photo_path'));
reset role;
set local role anon;
select pg_temp.market_check(exists(select from storage.objects where bucket_id='marketplace-photos' and name=current_setting('partlink.test_photo_path')),'public photo visible only during publication');
select pg_temp.market_check(public.marketplace_photo_ids(array[current_setting('partlink.test_market_listing')::uuid]) = array[current_setting('partlink.test_market_listing')::uuid],'bounded photo lookup');
select pg_temp.market_check(jsonb_array_length(public.find_marketplace_offers())=21,'twenty results plus one pagination sentinel');
select pg_temp.market_check(jsonb_array_length(public.find_marketplace_offers('{"page":2}'))=5,'remaining items on second page');
select pg_temp.market_check(not exists(select from jsonb_array_elements(public.find_marketplace_offers()) with ordinality a(v,i)
  join jsonb_array_elements(public.find_marketplace_offers('{"page":2}')) b(v)
  on a.v->>'listing_id'=b.v->>'listing_id' where a.i<=20),'stable non-overlapping pages');
select pg_temp.market_check(public.find_marketplace_offers('{"q":"lab10"}')->0->>'match'='exact-identifier','part punctuation normalization');
select pg_temp.market_check(public.find_marketplace_offers('{"manufacturer":"synthetic maker","model":"l14","category":"keyboard","component":"replaceable",
  "location":"kampala","part":"LAB10","alternatives":"1"}')->1->>'match'='potential-alternative','scoped alternatives label');
select pg_temp.market_check(jsonb_array_length(public.find_marketplace_offers('{"part":"LAB10","alternatives":"1"}'))=1,'alternatives require identity context');
select pg_temp.market_check(public.find_marketplace_offers('{"condition":"used","availability":"in-stock","currency":"KES","min":1010,"max":1015,
  "sort":"price-desc"}')->0->>'price_minor'='1015','single-currency bounded price sort');
select pg_temp.market_check(jsonb_array_length(public.find_marketplace_offers('{"currency":"USD","min":1011,"max":1011}'))=1,'USD range exact');
select pg_temp.market_check(public.find_marketplace_offers('{"location":"Entebbe"}')='[]','location filter excludes unrelated towns');
select pg_temp.market_check(public.find_marketplace_offers('{"condition":"refurbished"}')='[]','condition filter');
select pg_temp.market_check(public.find_marketplace_offers('{"q":"LAB-12"}')='[]','private offer excluded from search');
select pg_temp.market_check(public.get_marketplace_offer(current_setting('partlink.test_private_listing')::uuid) is null,'private detail excluded');
select pg_temp.market_check(public.get_marketplace_supplier(current_setting('partlink.test_market_supplier')::uuid) =
  '{"supplier_name":"Synthetic Market Parts","locality":"Kampala","country_code":"UG"}','only approved supplier identity fields');
with detail as (select public.get_marketplace_offer(current_setting('partlink.test_market_listing')::uuid) value)
select pg_temp.market_check(value->'specifications'='{"connector":"wide"}' and value->>'supplier_declares_fit'='true'
  and (value - array['listing_id','supplier_id','supplier_name','locality','country_code','manufacturer','model','part_number','category',
  'component_name','specifications','supplier_declares_fit','condition','availability','currency','price_minor','updated_at'])='{}',
  'allowlisted details only, no evidence verdict or private stock') from detail;
reset role;

-- Model a small pilot catalogue and record wall-clock time for ten bounded searches.
insert into public.catalogue_imports (owner_id,manufacturer,model,part_number,category,attributes,rights,source_label,original_row)
select '00000000-0000-4000-8000-000000001301','Synthetic Bench Maker','Bench Model '||(n%20),'BEN-'||n,'keyboard','{}','original',
  'Local benchmark','{"line":1,"headings":["part"],"cells":["benchmark"]}' from generate_series(1,3000) n;
insert into public.supplier_inventory(catalogue_id,quantity,condition,availability,currency,price_minor,published_at,published_verified_at,published_role_at,marketplace)
select c.id,7,'new','in-stock','KES',10000+(c.part_number::text like '%1')::int,now(),b.verified_at,r.assigned_at,
  '{"name":"Synthetic benchmark keyboard","declares_fit":false,"specifications":{}}'
from public.catalogue_imports c join public.supplier_business_profiles b on b.user_id=c.owner_id
join public.account_roles r on r.user_id=c.owner_id and r.role='supplier' where c.part_number like 'BEN-%';
analyze public.supplier_inventory;
analyze public.catalogue_imports;
set local role anon;
do $$
declare starting timestamptz := clock_timestamp(); n integer;
begin
  for n in 1..10 loop
    if jsonb_array_length(public.find_marketplace_offers('{"manufacturer":"Synthetic Bench Maker","model":"Bench Model 18",
      "location":"Kampala","currency":"KES","sort":"price-asc","page":3}')) <> 21
    then raise exception 'Marketplace benchmark result is incomplete'; end if;
  end loop;
  perform set_config('partlink.market_benchmark_ms',round(extract(epoch from clock_timestamp()-starting)*1000,2)::text,true);
end
$$;
select current_setting('partlink.market_benchmark_ms') as marketplace_ten_searches_ms;
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001301","is_anonymous":false}',true);
select pg_temp.market_check(pg_temp.market_save(10,1,'KES',false,false)=2,'owner withdraws publication');
reset role;
set local role anon;
select pg_temp.market_check(public.get_marketplace_offer(current_setting('partlink.test_market_listing')::uuid) is null,'withdrawal reflected in detail');
select pg_temp.market_check(not exists(select from storage.objects where bucket_id='marketplace-photos' and name=current_setting('partlink.test_photo_path')),'withdrawal invalidates the old image path');
reset role;

set local role service_role;
update public.supplier_business_profiles set verification_status='changes_requested'
  where user_id='00000000-0000-4000-8000-000000001301';
reset role;
set local role anon;
select pg_temp.market_check(public.get_marketplace_supplier(current_setting('partlink.test_market_supplier')::uuid) is null,'supplier page withdrawn');
select pg_temp.market_check(public.find_marketplace_offers() = '[]','verification revocation hides all published offers');
reset role;
update public.supplier_business_profiles set verification_status='verified' where user_id='00000000-0000-4000-8000-000000001301';
set local role anon;
select pg_temp.market_check(public.find_marketplace_offers() = '[]','new verification does not restore previous publication');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001301","is_anonymous":false}',true);
select pg_temp.market_check(pg_temp.market_save(11,1,'USD',true,true)=2,'supplier can renew consent');
reset role;
delete from public.account_roles where user_id='00000000-0000-4000-8000-000000001301';
set local role anon;
select pg_temp.market_check(public.find_marketplace_offers() = '[]','supplier role revocation hides all offers');
reset role;
select 'ok 1 - Phase 12C marketplace verification' as result;
rollback;
