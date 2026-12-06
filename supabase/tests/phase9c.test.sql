begin;
create function pg_temp.must(test boolean) returns void language plpgsql as $$
begin if test is distinct from true then raise exception 'Sourcing assertion failed'; end if; end $$;
create function pg_temp.denied(command text, expected text) returns void language plpgsql as $$
begin execute command; raise exception 'Expected denial %', expected;
exception when others then if sqlstate <> expected then raise; end if; end $$;
create function pg_temp.actor(uid text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'is_anonymous', false)::text, true)
$$;
create function pg_temp.reply(part text, version text default null, fields jsonb default '[]') returns jsonb language sql as $$
 select jsonb_build_object('action','submit','requestId','90000000-0000-4000-8000-000000000101','confirmed',true,
   'catalogueId',part,'quantity',2,'availability','in-stock','condition','new','unitMinor',500,'transportMinor',100,
   'validDays',14,'deliveryDays',2,'evidenceNote','Synthetic label reviewed','version',version,'sharedFields',fields)
$$;
insert into auth.users (id) select ('90000000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1,4) n;
insert into public.profiles (user_id, display_name) select id, 'Synthetic Phase 9C' from auth.users where id::text like '90000000-%';
insert into public.account_roles (user_id, role) values
 ('90000000-0000-4000-8000-000000000001','technician'), ('90000000-0000-4000-8000-000000000002','supplier'),
 ('90000000-0000-4000-8000-000000000003','supplier');
insert into public.supplier_profiles (user_id,trading_name) select user_id, 'Synthetic supplier' from public.account_roles where role='supplier';
insert into public.catalogue_imports (id, owner_id, manufacturer,model,part_number,category,attributes,source_label,rights,original_row) values
 ('90000000-0000-4000-8000-000000000021','90000000-0000-4000-8000-000000000002','Arcfield','Arcfield A14','AX-T14-201','touchpad','{"connector":"wide","private-only":"hidden"}','Synthetic','synthetic','{"line":1,"headings":["Part"],"cells":["AX-T14-201"]}'),
 ('90000000-0000-4000-8000-000000000022','90000000-0000-4000-8000-000000000002','Arcfield','Arcfield A14','AX-T14-202','touchpad','{}','Synthetic','synthetic','{"line":1,"headings":["Part"],"cells":["AX-T14-202"]}'),
 ('90000000-0000-4000-8000-000000000031','90000000-0000-4000-8000-000000000003','Arcfield','Arcfield A14','AX-T14-201','touchpad','{}','Synthetic','synthetic','{"line":1,"headings":["Part"],"cells":["AX-T14-201"]}');

set local role authenticated;
select pg_temp.actor('90000000-0000-4000-8000-000000000001');
select public.manage_sourcing('{"action":"create","confirmed":true,"requestId":"90000000-0000-4000-8000-000000000101","manufacturer":"Arcfield","model":"Arcfield  A14","partNumber":"AX-T14-201","component":"touchpad","scope":"Synthetic label check","quantity":2,"specifications":{"connector":"wide","private-only":"keep private"},"currency":"UGX","training":true}');
select pg_temp.must((select status = 'draft' from public.sourcing_requests where collaboration));
select pg_temp.denied($q$update public.sourcing_requests set status='open' where collaboration$q$, '42501');
select pg_temp.denied($q$insert into public.sourcing_participants (request_id,supplier_id) values ('90000000-0000-4000-8000-000000000101','90000000-0000-4000-8000-000000000002')$q$,'42501');
select pg_temp.denied($q$select public.manage_sourcing('{"action":"invite","confirmed":true,"requestId":"90000000-0000-4000-8000-000000000101","supplierId":"90000000-0000-4000-8000-000000000004"}')$q$,'42501');
select public.manage_sourcing('{"action":"invite","confirmed":true,"requestId":"90000000-0000-4000-8000-000000000101","supplierId":"90000000-0000-4000-8000-000000000002"}');
select pg_temp.actor('90000000-0000-4000-8000-000000000003');
select pg_temp.must(not exists (select 1 from public.sourcing_requests where collaboration));
select pg_temp.denied($q$select public.manage_sourcing(pg_temp.reply('90000000-0000-4000-8000-000000000031'))$q$,'42501');
select pg_temp.actor('90000000-0000-4000-8000-000000000002');
select pg_temp.must((select status = 'open' from public.sourcing_requests where collaboration));
select pg_temp.denied($q$select public.manage_sourcing(pg_temp.reply('90000000-0000-4000-8000-000000000031'))$q$,'23514');
select public.manage_sourcing(pg_temp.reply('90000000-0000-4000-8000-000000000022'));
select pg_temp.actor('90000000-0000-4000-8000-000000000001');
select pg_temp.denied($q$select public.manage_sourcing(jsonb_build_object('action','accept','confirmed',true,'requestId',request_id,'offerId',id,'version',updated_at)) from public.supplier_offers where offered_part='AX-T14-202'$q$,'23514');
select public.manage_sourcing('{"action":"invite","confirmed":true,"requestId":"90000000-0000-4000-8000-000000000101","supplierId":"90000000-0000-4000-8000-000000000003"}');
select pg_temp.actor('90000000-0000-4000-8000-000000000003');
select pg_temp.must((select count(*) = 0 from public.supplier_offers));
select public.manage_sourcing(pg_temp.reply('90000000-0000-4000-8000-000000000031'));
select public.manage_sourcing(jsonb_build_object('action','withdraw-offer','confirmed',true,'requestId',request_id,'version',updated_at)) from public.supplier_offers;
select public.manage_sourcing(pg_temp.reply('90000000-0000-4000-8000-000000000031', updated_at::text)) from public.supplier_offers;
select pg_temp.actor('90000000-0000-4000-8000-000000000001');
select public.manage_sourcing(jsonb_build_object('action','reject','confirmed',true,'requestId',request_id,'offerId',id,'version',updated_at))
  from public.supplier_offers where supplier_id='90000000-0000-4000-8000-000000000003';
select pg_temp.actor('90000000-0000-4000-8000-000000000003');
select pg_temp.must((select response = 'rejected' from public.supplier_offers));
select pg_temp.actor('90000000-0000-4000-8000-000000000002');
select pg_temp.must((select count(*) = 1 from public.supplier_offers));
select pg_temp.denied($q$select public.manage_sourcing(pg_temp.reply('90000000-0000-4000-8000-000000000021'))$q$,'23514');
select public.manage_sourcing(pg_temp.reply('90000000-0000-4000-8000-000000000021', updated_at::text)) from public.supplier_offers;
select pg_temp.must((select offered_specifications = '{}' from public.supplier_offers));
select pg_temp.denied($q$select public.manage_sourcing(pg_temp.reply('90000000-0000-4000-8000-000000000021', updated_at::text, '["private-only"]')) from public.supplier_offers$q$,'23514');
select public.manage_sourcing(pg_temp.reply('90000000-0000-4000-8000-000000000021', updated_at::text, '["connector"]')) from public.supplier_offers;
select pg_temp.actor('90000000-0000-4000-8000-000000000001');
select pg_temp.must((select offered_specifications = '{"connector":"wide"}' from public.supplier_offers where response='pending'));
select pg_temp.must(not exists (select 1 from public.catalogue_imports where owner_id <> auth.uid()));
select public.manage_sourcing('{"action":"revoke","confirmed":true,"requestId":"90000000-0000-4000-8000-000000000101","supplierId":"90000000-0000-4000-8000-000000000003"}');
select pg_temp.actor('90000000-0000-4000-8000-000000000003');
select pg_temp.must(not exists (select 1 from public.sourcing_requests where collaboration));
select pg_temp.must(not exists (select 1 from public.supplier_offers));
select pg_temp.actor('90000000-0000-4000-8000-000000000001');
select public.manage_sourcing(jsonb_build_object('action','accept','confirmed',true,'requestId',request_id,'offerId',id,'version',updated_at)) from public.supplier_offers where response='pending';
select pg_temp.must((select status = 'closed' from public.sourcing_requests where collaboration));
select pg_temp.must((select count(*) = 1 from public.supplier_offers where response='accepted'));
select pg_temp.actor('90000000-0000-4000-8000-000000000002');
select pg_temp.must((select response = 'accepted' from public.supplier_offers));
select pg_temp.denied($q$select public.manage_sourcing(pg_temp.reply('90000000-0000-4000-8000-000000000021'))$q$,'42501');
reset role;
select pg_temp.must(not has_function_privilege('anon','public.manage_sourcing(jsonb)','EXECUTE'));
select pg_temp.must(not has_function_privilege('service_role','public.manage_sourcing(jsonb)','EXECUTE'));
select pg_temp.must(not has_function_privilege('authenticated','partlink_internal.sourcing_identity(text)','EXECUTE'));
select pg_temp.must((select prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid = 'public.manage_sourcing(jsonb)'::regprocedure));
rollback;
select 'ok 1 - Phase 9C controlled sourcing and isolation' as result;
