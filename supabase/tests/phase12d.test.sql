begin;
create function pg_temp.quote_assert(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'Quotation assertion failed: %', label; end if; end
$$;
create function pg_temp.quote_error(statement text, expected text) returns void language plpgsql as $$
begin
  begin execute statement; exception when others then if sqlstate = expected then return; else raise; end if; end;
  raise exception 'Expected quotation SQLSTATE %', expected;
end
$$;
create function pg_temp.quote_id(n integer) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || lpad(n::text,4,'0'))::uuid
$$;
create function pg_temp.qact(n integer, op integer, name text, version integer, extra jsonb default '{}') returns uuid
language sql as $$
  select public.manage_marketplace_quote(jsonb_build_object('requestId',pg_temp.quote_id(n),'operationId',pg_temp.quote_id(op),
    'action',name,'version',version,'confirmed',true) || extra)
$$;
create function pg_temp.draft(n integer, op integer, qty integer default 2) returns uuid language sql as $$
  select pg_temp.qact(n,op,'draft',0,jsonb_build_object('listingId',current_setting('partlink.quotation_test_listing')::uuid,
    'quantity',qty,'fulfillment','delivery','requirements','Synthetic private request requirement',
    'requiredBy',(clock_timestamp() at time zone 'UTC')::date+7))
$$;
create function pg_temp.submit(n integer, op integer, rev integer, qty integer default 2, unit_price bigint default 12345,
  code text default 'KES', terms text default 'Synthetic delivery within three days') returns uuid language sql as $$
  select pg_temp.qact(n,op,'quote',rev,jsonb_build_object('quantity',qty,'currency',code,'unitMinor',unit_price,
    'deliveryMinor',550,'fulfillment','delivery','availability','in-stock','validDays',3,'note',terms))
$$;

insert into auth.users (id) select pg_temp.quote_id(n) from generate_series(1401,1403) n;
insert into public.profiles(user_id,display_name) select pg_temp.quote_id(n),'Synthetic quotation account' from generate_series(1401,1403) n;
insert into public.account_roles(user_id,role) values (pg_temp.quote_id(1402),'supplier'),(pg_temp.quote_id(1403),'supplier');
insert into public.supplier_profiles(user_id,trading_name) values (pg_temp.quote_id(1402),'Private trading label'),(pg_temp.quote_id(1403),'Other synthetic supplier');
insert into public.supplier_business_profiles (user_id,business_name,business_email,country_code,locality,service_areas,device_categories,part_categories)
values (pg_temp.quote_id(1402),'Synthetic Quote Supplier','private@example.invalid','UG','Kampala','{Kampala}','{laptop}','{keyboard}');
update public.supplier_business_profiles set verification_status='verified' where user_id=pg_temp.quote_id(1402);
insert into public.catalogue_imports (id,owner_id,manufacturer,model,part_number,category,attributes,rights,source_label,original_row)
values (pg_temp.quote_id(1410),pg_temp.quote_id(1402),'Synthetic Maker','X14','X14-KB','keyboard','{}','original','Fixture private source',
  '{"line":1,"headings":["private"],"cells":["internal cost"]}');
insert into public.supplier_inventory(catalogue_id,listing_id,quantity,condition,availability,currency,price_minor,
  published_at,published_verified_at,published_role_at,marketplace)
select pg_temp.quote_id(1410),pg_temp.quote_id(1411),7,'used','in-stock','KES',13000,now(),b.verified_at,r.assigned_at,
  '{"name":"Synthetic quote keyboard","declares_fit":true,"specifications":{}}'
from public.supplier_business_profiles b join public.account_roles r on r.user_id=b.user_id where b.user_id=pg_temp.quote_id(1402);
select set_config('partlink.quotation_test_listing',pg_temp.quote_id(1411)::text,true);

set local role anon;
select pg_temp.quote_assert(not public.marketplace_quote_enabled(pg_temp.quote_id(1411)),'supplier consent off by default');
select pg_temp.quote_error('select public.read_marketplace_quotes()','42501');
select pg_temp.quote_error('select pg_temp.draft(1420,1500)','42501');
reset role;

set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1401),'is_anonymous',false)::text,true);
select pg_temp.quote_error('select pg_temp.draft(1420,1500)','42501');
reset role;

set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1402),'is_anonymous',false)::text,true);
update public.supplier_business_profiles set accepts_marketplace_quotes=true where user_id=pg_temp.quote_id(1402);
select pg_temp.quote_assert(public.marketplace_quote_enabled(pg_temp.quote_id(1411)),'supplier opted in');
select pg_temp.quote_error('select pg_temp.draft(1420,1500)','42501');
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1401),'is_anonymous',true)::text,true);
select pg_temp.quote_error('select pg_temp.draft(1420,1500)','42501');
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1401),'is_anonymous',false)::text,true);
select pg_temp.quote_error('select pg_temp.draft(1420,1500,0)','23514');
select pg_temp.draft(1420,1500);
select pg_temp.draft(1420,1500);
select pg_temp.quote_assert((select count(*)=1 from public.sourcing_quote_events where request_id=pg_temp.quote_id(1420)),'duplicate draft is idempotent');
select pg_temp.quote_error('select pg_temp.draft(1420,1501)','42501');
select pg_temp.quote_error($q$update public.sourcing_requests set quantity=9 where id=pg_temp.quote_id(1420)$q$,'42501');
select pg_temp.quote_error($q$insert into public.sourcing_participants (request_id,supplier_id) values (pg_temp.quote_id(1420),pg_temp.quote_id(1403))$q$,'42501');
select pg_temp.quote_error($q$select public.manage_sourcing(jsonb_build_object('action','invite','requestId',pg_temp.quote_id(1420),
  'supplierId',pg_temp.quote_id(1403),'confirmed',true))$q$,'42501');
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1402),'is_anonymous',false)::text,true);
select pg_temp.quote_assert(public.read_marketplace_quotes(pg_temp.quote_id(1420))='[]','draft hidden from selected supplier');
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1401),'is_anonymous',false)::text,true);
select pg_temp.qact(1420,1501,'send',1);
select pg_temp.qact(1420,1501,'send',1);
select pg_temp.quote_assert((select count(*)=1 from public.sourcing_participants where request_id=pg_temp.quote_id(1420)),'exactly one addressed supplier');
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1403),'is_anonymous',false)::text,true);
select pg_temp.quote_assert(public.read_marketplace_quotes(pg_temp.quote_id(1420))='[]','nonparticipant gets no request or events');
select pg_temp.quote_error('select pg_temp.submit(1420,1502,2)','42501');
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1402),'is_anonymous',false)::text,true);
select pg_temp.quote_assert(public.read_marketplace_quotes(pg_temp.quote_id(1420))->0->>'state'='requested','addressed supplier can read');
select pg_temp.qact(1420,1502,'review',2);
select pg_temp.quote_error('select pg_temp.submit(1420,1503,3,1000)','23514');
select pg_temp.quote_error('select pg_temp.submit(1420,1503,3,2,0)','23514');
select pg_temp.quote_error('select pg_temp.submit(1420,1503,3,2,12345,''USD'')','23514');
select pg_temp.submit(1420,1503,3,1);
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1401),'is_anonymous',false)::text,true);
select pg_temp.quote_error('select pg_temp.qact(1420,1504,''accept'',4)','23514');
select pg_temp.qact(1420,1504,'counter',4,'{"currency":"KES","deliveryMinor":0,"fulfillment":"collection","note":"Synthetic proposed terms"}');
select pg_temp.quote_error('select pg_temp.qact(1420,1505,''accept'',5)','23514');
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1402),'is_anonymous',false)::text,true);
select pg_temp.submit(1420,1505,5,2,11000);
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1401),'is_anonymous',false)::text,true);
select pg_temp.quote_error('select pg_temp.qact(1420,1506,''accept'',4)','23514');
select pg_temp.qact(1420,1506,'accept',6);
select pg_temp.qact(1420,1506,'accept',6);
select pg_temp.quote_error('select pg_temp.qact(1420,1507,''withdraw'',7)','23514');
update public.supplier_offers set unit_price_minor=1 where request_id=pg_temp.quote_id(1420);
select pg_temp.quote_assert((select unit_price_minor=11000 from public.supplier_offers where request_id=pg_temp.quote_id(1420)),
  'direct update cannot change accepted offer');
select pg_temp.quote_assert((select terms->>'totalMinor'='22550' and terms->>'quoteVersion'='6'
  and terms=(select terms from public.sourcing_quote_events where request_id=pg_temp.quote_id(1420) and version=6)
  from public.sourcing_quote_events where request_id=pg_temp.quote_id(1420) and action='accept'),'accepted terms exact and immutable');
select pg_temp.quote_assert((select proposal->>'deliveryMinor'='0' from public.sourcing_quote_events where request_id=pg_temp.quote_id(1420)
  and action='counter'),'numeric zero counteroffer retained');
select pg_temp.quote_assert(public.read_marketplace_quotes()->0->'comparison'->>'totalMinor'='22550' and
  not ((public.read_marketplace_quotes()->0->'comparison') ? 'deliveryTerms'),'comparison shows prices without thread terms');
select pg_temp.quote_assert((select count(*)=2 from public.sourcing_quote_events where request_id=pg_temp.quote_id(1420)
  and action='quote'),'both supplier revisions retained');
select pg_temp.quote_assert((select response='accepted' and quantity=2 from public.supplier_offers where request_id=pg_temp.quote_id(1420)),
  'existing offer row records acceptance');

select pg_temp.draft(1421,1510);
select pg_temp.qact(1421,1511,'send',1);
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1402),'is_anonymous',false)::text,true);
select pg_temp.submit(1421,1512,2);
select pg_temp.qact(1421,1513,'withdraw-quote',3);
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1401),'is_anonymous',false)::text,true);
select pg_temp.quote_error('select pg_temp.qact(1421,1514,''accept'',4)','23514');
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1402),'is_anonymous',false)::text,true);
select pg_temp.submit(1421,1514,4);
reset role;

-- Backdate the synthetic terms to exercise quote validity separately from the request deadline.
update public.supplier_offers set observed_at=clock_timestamp()-interval '2 hours', expires_at=clock_timestamp()-interval '1 hour'
  where request_id=pg_temp.quote_id(1421);
update public.sourcing_quote_events set terms=jsonb_set(terms,'{validUntil}',to_jsonb(clock_timestamp()-interval '1 hour'))
  where request_id=pg_temp.quote_id(1421) and version=5;
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1401),'is_anonymous',false)::text,true);
select pg_temp.quote_assert(public.read_marketplace_quotes(pg_temp.quote_id(1421))->0->>'state'='expired','expired view uses stored quote validity');
select pg_temp.quote_error('select pg_temp.qact(1421,1515,''accept'',5)','23514');
select pg_temp.qact(1421,1516,'withdraw',5);

select pg_temp.draft(1422,1520);
select pg_temp.qact(1422,1521,'send',1);
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1402),'is_anonymous',false)::text,true);
select pg_temp.qact(1422,1522,'decline',2,'{"note":"Synthetic part unavailable"}');
select pg_temp.quote_assert(public.read_marketplace_quotes(pg_temp.quote_id(1422))->0->>'state'='declined','supplier can revisit declined request');

select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1401),'is_anonymous',false)::text,true);
select pg_temp.draft(1423,1530);
select pg_temp.qact(1423,1531,'send',1);
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1402),'is_anonymous',false)::text,true);
select pg_temp.submit(1423,1532,2);
reset role;

update public.supplier_inventory set marketplace=null where listing_id=pg_temp.quote_id(1411);
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1401),'is_anonymous',false)::text,true);
select pg_temp.quote_error('select pg_temp.draft(1424,1540)','42501');
select pg_temp.quote_error('select pg_temp.qact(1423,1533,''accept'',3)','42501');
select pg_temp.quote_assert(public.read_marketplace_quotes(pg_temp.quote_id(1420))->0->>'state'='accepted','withdrawal does not change accepted history');
reset role;
delete from public.account_roles where user_id=pg_temp.quote_id(1402) and role='supplier';
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.quote_id(1402),'is_anonymous',false)::text,true);
select pg_temp.quote_assert(public.read_marketplace_quotes(pg_temp.quote_id(1423))='[]','supplier loses access after role removal');
select pg_temp.quote_error('select pg_temp.submit(1423,1534,3)','42501');
reset role;
select pg_temp.quote_assert((select quantity=7 and price_minor=13000 and revision=1 from public.supplier_inventory
  where listing_id=pg_temp.quote_id(1411)),'quotation does not reserve, reprice or edit stock');
select 'ok 1 - Phase 12D commercial quotation verification' as result;
rollback;
