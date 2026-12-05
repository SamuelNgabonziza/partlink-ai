
begin;

create function pg_temp.check_result(ok boolean, description text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Check failed: %', description; end if;
end
$$;
create function pg_temp.expect_error(command text, expected text) returns void language plpgsql as $$
begin
  begin
    execute command;
  exception when others then
    if sqlstate = expected then return; end if;
    raise;
  end;
  raise exception 'Expected SQLSTATE %: %', expected, command;
end
$$;
create function pg_temp.expect_rows(command text, expected integer) returns void language plpgsql as $$
declare affected integer;
begin
  execute command;
  get diagnostics affected = row_count;
  perform pg_temp.check_result(affected = expected, command);
end
$$;

-- Disposable identities. No login or external messaging occurs.
insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000000101'), ('00000000-0000-4000-8000-000000000102'),
  ('00000000-0000-4000-8000-000000000103'), ('00000000-0000-4000-8000-000000000104');

select pg_temp.check_result(count(*) filter (where relname <> 'catalogue_imports') = 15 and bool_and(relrowsecurity), 'all public application tables have RLS')
from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r';
select pg_temp.check_result(count(*) = 15 and bool_and(relrowsecurity), 'all private catalogue tables have RLS')
from pg_class where relnamespace = 'partlink_catalogue'::regnamespace and relkind = 'r';
create table public.phase5b_default_privilege_probe (id integer);
select pg_temp.check_result(not (
  has_table_privilege('anon', 'public.phase5b_default_privilege_probe', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  or has_table_privilege('authenticated', 'public.phase5b_default_privilege_probe', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  or has_table_privilege('service_role', 'public.phase5b_default_privilege_probe', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
), 'remaining schema defaults removed for future postgres tables');

-- Fixture simulates editorial approval and is rolled back. Every source URL uses the reserved invalid domain.
insert into partlink_catalogue.revisions (id, revision_date, summary, data_class, publication_approved_by, redistribution_basis)
values ('fixture-v1', '2026-01-01', 'Disposable synthetic test fixture', 'synthetic', 'Test operator', 'Disposable test only');
select pg_temp.expect_error($q$select partlink_catalogue.publish_revision('fixture-v1')$q$, '23514');
update partlink_catalogue.revisions set data_class = 'reviewed' where id = 'fixture-v1';
insert into partlink_catalogue.manufacturers values ('fixture-v1', 'maker', 'Synthetic Manufacturer');
insert into partlink_catalogue.device_families values ('fixture-v1', 'family', 'maker', 'Synthetic Family');
insert into partlink_catalogue.device_models values ('fixture-v1', 'model', 'family', 'Synthetic Model');
insert into partlink_catalogue.configuration_fields values ('fixture-v1', 'model', 'connector', 'Connector');
select pg_temp.expect_error($q$select partlink_catalogue.publish_revision('fixture-v1')$q$, '23514');
insert into partlink_catalogue.configuration_values values ('fixture-v1', 'model', 'connector', 'wide');
insert into partlink_catalogue.device_variants values ('fixture-v1', 'variant', 'model', 'Wide');
select pg_temp.expect_error($q$insert into partlink_catalogue.variant_conditions
  values ('fixture-v1', 'model', 'variant', 'connector', 'unknown')$q$, '23503');
insert into partlink_catalogue.variant_conditions values ('fixture-v1', 'model', 'variant', 'connector', 'wide');
insert into partlink_catalogue.components values ('fixture-v1', 'component', 'touchpad', 'assembly', 'Synthetic assembly');
insert into partlink_catalogue.parts (revision_id, id, manufacturer_id, component_id, part_number, name)
values ('fixture-v1', 'part', 'maker', 'component', 'AB-12', 'Synthetic part');
select pg_temp.expect_error($q$insert into partlink_catalogue.parts (revision_id,id,manufacturer_id,component_id,part_number,name)
  values ('fixture-v1','duplicate','maker','component',' ab12 ','Duplicate')$q$, '23505');
insert into partlink_catalogue.component_specifications values ('fixture-v1','part','connector-width','wide',null);
select pg_temp.expect_error($q$insert into partlink_catalogue.component_specifications
  values ('fixture-v1','unknown','connector-width','wide',null)$q$, '23503');
insert into partlink_catalogue.evidence_sources (revision_id,id,publisher,title,edition,url,reuse,permission_basis)
values ('fixture-v1','source','Synthetic Publisher','Test sample','1','https://example.invalid/reviewed','public-approved','Test only'),
  ('fixture-v1','restricted','Synthetic Publisher','Private sample','1','https://example.invalid/restricted','local-only',null);
insert into partlink_catalogue.compatibility_assertions (revision_id,id,variant_id,part_id,effect)
values ('fixture-v1','positive','variant','part','compatible');
select pg_temp.expect_error($q$select partlink_catalogue.publish_revision('fixture-v1')$q$, '23514');
update partlink_catalogue.compatibility_assertions set review_status='verified', verified_on='2026-01-01',
  reviewed_by='Test operator', decision_basis='The fixture explicitly lists the part for the wide connector.';
select pg_temp.expect_error($q$select partlink_catalogue.publish_revision('fixture-v1')$q$, '23514');
insert into partlink_catalogue.assertion_citations values ('fixture-v1','positive','source','Synthetic section 1');
insert into partlink_catalogue.compatibility_assertions
  (revision_id,id,variant_id,part_id,effect,review_status,verified_on,reviewed_by,decision_basis)
values ('fixture-v1','opposed','variant','part','mismatch','verified','2026-01-01','Test operator','Contradictory held record');
insert into partlink_catalogue.assertion_citations values ('fixture-v1','opposed','restricted','Held synthetic section');
select pg_temp.expect_error($q$select partlink_catalogue.publish_revision('fixture-v1')$q$, '23514');
update partlink_catalogue.compatibility_assertions set review_status='withdrawn', decision_basis='Test operator withdrew erroneous evidence'
where id='opposed';
select partlink_catalogue.publish_revision('fixture-v1');
select snapshot as evaluator_fixture from public.catalogue_releases where revision_id = 'fixture-v1';
select pg_temp.expect_error($q$update public.catalogue_releases set snapshot=snapshot - 'parts'$q$, '23514');
select pg_temp.expect_error($q$delete from public.catalogue_releases$q$, '23514');
select pg_temp.expect_error($q$update partlink_catalogue.parts set name='Change after publication'$q$, '23514');
select pg_temp.expect_error($q$update partlink_catalogue.revisions set summary='Change released summary'$q$, '23514');

set local role anon;
select pg_temp.check_result(count(*) = 1 and bool_and(jsonb_array_length(snapshot->'assertions') = 1
  and jsonb_array_length(snapshot->'sources') = 1
  and snapshot->'parts'->0->>'partNumber' = 'AB-12'
  and snapshot->'assertions'->0->'citations'->0->>'locator' = 'Synthetic section 1'), 'approved projection only')
from public.catalogue_releases;
select pg_temp.expect_error($q$select * from partlink_catalogue.evidence_sources$q$, '42501');
select pg_temp.expect_error($q$select * from public.repair_jobs$q$, '42501');
select pg_temp.expect_error($q$select partlink_catalogue.publish_revision('fixture-v1')$q$, '42501');
select pg_temp.expect_error($q$delete from public.catalogue_releases$q$, '42501');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000101","is_anonymous":false}';
insert into public.profiles (display_name) values ('Synthetic customer');
insert into public.user_preferences default values;
select pg_temp.check_result(currency = 'UGX' and not history_opt_in, 'UGX and no history by default') from public.user_preferences;
select pg_temp.expect_error($q$insert into public.saved_devices (catalogue_revision,model_id,label)
  values ('fixture-v1','model','My sample device')$q$, '42501');
update public.user_preferences set history_opt_in=true;
insert into public.saved_devices (catalogue_revision,model_id,label) values ('fixture-v1','model','My sample device');
insert into public.repair_jobs (id,title,status,saved)
values ('00000000-0000-4000-8000-000000000201','Private repair','completed',true);
select pg_temp.check_result(closed_at is not null, 'completed repairs record a closure date') from public.repair_jobs;
insert into public.device_identifications (id,job_id,input_method,catalogue_revision,model_id)
values ('00000000-0000-4000-8000-000000000401','00000000-0000-4000-8000-000000000201','typed','fixture-v1','model');
insert into public.repair_quotations (id,job_id)
values ('00000000-0000-4000-8000-000000000202','00000000-0000-4000-8000-000000000201');
insert into public.quotation_line_items (quotation_id,kind,description,quantity,unit_cost_minor,unit_charge_minor)
values ('00000000-0000-4000-8000-000000000202','part','Synthetic replacement',3,42001,50000);
select pg_temp.check_result(quantity * unit_cost_minor = 126003, 'integer money remains exact') from public.quotation_line_items;
select pg_temp.expect_error($q$update public.quotation_line_items set unit_cost_minor=-1$q$, '23514');
select pg_temp.expect_error($q$insert into public.account_roles (user_id,role)
  values ('00000000-0000-4000-8000-000000000101','supplier')$q$, '42501');
select pg_temp.expect_error($q$update public.profiles set user_id='00000000-0000-4000-8000-000000000102'$q$, '42501');
select pg_temp.expect_error($q$truncate public.repair_jobs$q$, '42501');
insert into public.sourcing_requests (id,device_model,component,scope,status)
values ('00000000-0000-4000-8000-000000000301','Synthetic Model','touchpad','Wide connector','open'),
  ('00000000-0000-4000-8000-000000000305','Other Model','keyboard','Unshared','open');
select pg_temp.expect_error($q$update public.sourcing_requests set scope='Changed' where id='00000000-0000-4000-8000-000000000301'$q$, '23514');

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000102","is_anonymous":false}';
insert into public.profiles (display_name) values ('Second synthetic customer');
select pg_temp.check_result(count(*) = 0, 'other repair is hidden') from public.repair_jobs;
select pg_temp.check_result(count(*) = 0, 'other quotation is hidden') from public.repair_quotations;
select pg_temp.check_result(count(*) = 0, 'other quotation lines are hidden') from public.quotation_line_items;
select pg_temp.check_result(count(*) = 0, 'other saved devices are hidden') from public.saved_devices;
select pg_temp.expect_rows($q$update public.repair_jobs set title='Attempted update'$q$, 0);
select pg_temp.expect_rows($q$delete from public.repair_quotations$q$, 0);
select pg_temp.expect_error($q$insert into public.repair_quotations (job_id)
  values ('00000000-0000-4000-8000-000000000201')$q$, '23503');
select pg_temp.expect_error($q$insert into public.quotation_line_items (quotation_id,kind,description,quantity,unit_cost_minor,unit_charge_minor)
  values ('00000000-0000-4000-8000-000000000202','part','Invalid tenant',1,0,0)$q$, '23503');

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000101","is_anonymous":true}';
select pg_temp.check_result(count(*) = 0, 'anonymous-auth token has no private profile access') from public.profiles;
select pg_temp.expect_error($q$insert into public.repair_jobs(title) values ('Forbidden')$q$, '42501');
reset role;

insert into public.profiles (user_id,display_name) values
  ('00000000-0000-4000-8000-000000000103','Synthetic supplier test A'),
  ('00000000-0000-4000-8000-000000000104','Synthetic supplier test B');
insert into public.account_roles (user_id,role) values
  ('00000000-0000-4000-8000-000000000103','supplier'), ('00000000-0000-4000-8000-000000000104','supplier');
insert into public.supplier_profiles (user_id,trading_name) values
  ('00000000-0000-4000-8000-000000000103','Synthetic supplier A'),
  ('00000000-0000-4000-8000-000000000104','Synthetic supplier B');

insert into public.compatibility_assessments
  (owner_id,job_id,identification_id,catalogue_revision,requested_model,model_id,part_id,configuration,verdict,decision_basis,evaluated_on)
values ('00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000401',
  'fixture-v1','model','model','part','{"connector":"wide"}','documented-compatible','Rolled-back evaluator fixture','2026-01-01');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000101","is_anonymous":false}';
select pg_temp.check_result(count(*) = 1, 'owner reads assessment') from public.compatibility_assessments;
select pg_temp.expect_error($q$update public.compatibility_assessments set verdict='documented-mismatch'$q$, '42501');
insert into public.sourcing_participants (request_id,supplier_id) values
  ('00000000-0000-4000-8000-000000000301','00000000-0000-4000-8000-000000000103'),
  ('00000000-0000-4000-8000-000000000301','00000000-0000-4000-8000-000000000104');
insert into public.supplier_offers (owner_id,request_id,origin,manual_source,condition,unit_price_minor,quantity)
values ('00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000301','manual','Synthetic manual reply','unspecified',0,1);
select pg_temp.expect_error($q$insert into public.supplier_offers (owner_id,request_id,supplier_id,origin,condition,unit_price_minor,quantity)
values ('00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000301','00000000-0000-4000-8000-000000000103',
  'authenticated-supplier','new',0,1)$q$, '42501');

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000103","is_anonymous":false}';
select pg_temp.check_result(count(*) = 1, 'supplier sees only its shared request') from public.sourcing_requests;
select pg_temp.check_result(count(*) = 0, 'supplier sees no private customer information') from public.repair_jobs;
select pg_temp.check_result(count(*) = 0, 'supplier sees no private customer assessments') from public.compatibility_assessments;
select pg_temp.check_result(count(*) = 0, 'supplier cannot see manual offers') from public.supplier_offers;
select pg_temp.expect_error($q$insert into public.supplier_offers
  (owner_id,request_id,supplier_id,origin,condition,unit_price_minor,quantity)
values ('00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000305','00000000-0000-4000-8000-000000000103',
  'authenticated-supplier','new',40000,1)$q$, '42501');
insert into public.supplier_offers (id,owner_id,request_id,supplier_id,origin,condition,unit_price_minor,quantity)
values ('00000000-0000-4000-8000-000000000501','00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000301',
  '00000000-0000-4000-8000-000000000103','authenticated-supplier','new',40000,1);
select pg_temp.expect_error($q$update public.supplier_offers set availability='in-stock'$q$, '23514');
select pg_temp.expect_rows($q$update public.supplier_offers set unit_price_minor=41000$q$, 1);
select pg_temp.expect_rows($q$delete from public.supplier_offers$q$, 0);
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000104","is_anonymous":false}';
select pg_temp.check_result(count(*) = 0, 'competing offers are hidden') from public.supplier_offers;
select pg_temp.expect_rows($q$update public.supplier_offers set unit_price_minor=1$q$, 0);
select pg_temp.expect_rows($q$delete from public.supplier_offers$q$, 0);
select pg_temp.expect_error($q$insert into public.sourcing_participants(request_id,supplier_id)
  values ('00000000-0000-4000-8000-000000000301','00000000-0000-4000-8000-000000000103')$q$, '23503');

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000101","is_anonymous":false}';
select pg_temp.check_result(count(*) = 2, 'request owner reads manual and supplier offers') from public.supplier_offers;
select pg_temp.expect_rows($q$update public.supplier_offers set unit_price_minor=1 where origin='authenticated-supplier'$q$, 0);
select pg_temp.expect_rows($q$delete from public.supplier_offers where origin='authenticated-supplier'$q$, 0);
delete from public.sourcing_participants where supplier_id='00000000-0000-4000-8000-000000000103';
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000103","is_anonymous":false}';
select pg_temp.check_result(count(*) = 0, 'revoked supplier loses request access') from public.sourcing_requests;
select pg_temp.check_result(count(*) = 0, 'revoked supplier loses offer access') from public.supplier_offers;
reset role;

delete from public.account_roles where user_id='00000000-0000-4000-8000-000000000104' and role='supplier';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000104","is_anonymous":false}';
select pg_temp.check_result(count(*) = 0, 'revoked role cannot use an existing invitation') from public.sourcing_requests;
select pg_temp.check_result(count(*) = 0, 'revoked role cannot see its supplier profile') from public.supplier_profiles;
reset role;

insert into partlink_catalogue.revisions (id,previous_id,revision_date,summary,data_class,publication_approved_by,redistribution_basis)
values ('fixture-v2','fixture-v1','2026-01-02','Synthetic correction','reviewed','Test operator','Test only');
select pg_temp.expect_error($q$insert into partlink_catalogue.device_models values ('fixture-v2','other','family','Cross revision')$q$, '23503');
select partlink_catalogue.publish_revision('fixture-v2');
select pg_temp.expect_error($q$update public.catalogue_releases set retired_at=null where revision_id='fixture-v1'$q$, '23514');
set local role anon;
select pg_temp.check_result(count(*) = 1 and min(revision_id) = 'fixture-v2', 'previous release is removed from anonymous reads')
from public.catalogue_releases;
reset role;

select '1..1';
select 'ok 1 - Phase 5B constraints, catalogue, grants, provenance and tenant policies';
rollback;
