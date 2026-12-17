begin;
create function pg_temp.assert_supplier(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Supplier check failed: %', label; end if;
end
$$;
create function pg_temp.supplier_error(command text, expected text) returns void language plpgsql as $$
begin
  begin execute command;
  exception when others then
    if sqlstate = expected then return; end if;
    raise;
  end;
  raise exception 'Expected supplier SQLSTATE %', expected;
end
$$;

insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000001201'), ('00000000-0000-4000-8000-000000001202');
insert into public.profiles (user_id, display_name) values
  ('00000000-0000-4000-8000-000000001201', 'Synthetic owner'),
  ('00000000-0000-4000-8000-000000001202', 'Synthetic other supplier');
insert into public.account_roles (user_id, role) values ('00000000-0000-4000-8000-000000001202', 'supplier');

set local role anon;
select pg_temp.supplier_error($q$select * from public.supplier_business_profiles$q$, '42501');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001201","is_anonymous":true}',true);
select pg_temp.supplier_error($q$insert into public.supplier_business_profiles
  (business_name,business_email,country_code,locality,service_areas,device_categories,part_categories)
  values ('Synthetic parts','parts@example.invalid','UG','Kampala',array['Kampala'],array['laptop'],array['keyboard'])$q$, '42501');

select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001201","is_anonymous":false}',true);
insert into public.supplier_business_profiles
  (business_name,business_email,country_code,locality,service_areas,device_categories,part_categories)
  values ('Synthetic parts','parts@example.invalid','UG','Kampala',array['Kampala'],array['laptop'],array['keyboard']);
select pg_temp.assert_supplier(
  (select verification_status = 'pending' and verified_at is null and user_id = auth.uid() from public.supplier_business_profiles),
  'registration is owned and pending');
select pg_temp.assert_supplier(not exists(select from public.account_roles where role = 'supplier'), 'registration grants no supplier role');
select pg_temp.supplier_error($q$update public.supplier_business_profiles set verification_status = 'verified'$q$, '42501');
select pg_temp.supplier_error($q$update public.supplier_business_profiles set user_id = '00000000-0000-4000-8000-000000001202'$q$, '42501');
select pg_temp.supplier_error($q$update public.supplier_business_profiles set service_areas = array['Kampala','kampala']$q$, '23514');
select pg_temp.supplier_error($q$update public.supplier_business_profiles set device_categories = array['laptop','laptop']$q$, '23514');
select pg_temp.supplier_error($q$update public.supplier_business_profiles set part_categories = array['invented']$q$, '23514');
select pg_temp.supplier_error($q$update public.supplier_business_profiles set business_email = null$q$, '23514');

select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001202","is_anonymous":false}',true);
select pg_temp.assert_supplier(not exists(select from public.supplier_business_profiles), 'cross-account read denied');
with changed as (update public.supplier_business_profiles set locality = 'Entebbe' returning user_id)
select pg_temp.assert_supplier(not exists(select from changed), 'cross-account update denied');
reset role;

set local role service_role;
select pg_temp.supplier_error($q$update public.supplier_business_profiles set business_name = 'Changed by reviewer'$q$, '42501');
update public.supplier_business_profiles set verification_status = 'verified';
select pg_temp.assert_supplier((select verified_at is not null from public.supplier_business_profiles), 'review stamps verification');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000001201","is_anonymous":false}',true);
-- Equivalent to the PostgREST upsert's projected fields and default owner.
insert into public.supplier_business_profiles
  (business_name,business_email,business_phone,country_code,locality,service_areas,device_categories,part_categories)
  values ('Synthetic parts','parts@example.invalid',null,'UG','Kampala',array['Kampala'],array['laptop'],array['keyboard'])
on conflict (user_id) do update set business_name=excluded.business_name,business_email=excluded.business_email,
  business_phone=excluded.business_phone,country_code=excluded.country_code,locality=excluded.locality,
  service_areas=excluded.service_areas,device_categories=excluded.device_categories,part_categories=excluded.part_categories;
select pg_temp.assert_supplier((select verification_status = 'verified' from public.supplier_business_profiles), 'unchanged details retain verification');
update public.supplier_business_profiles set locality = 'Entebbe';
select pg_temp.assert_supplier((select verification_status = 'pending' and verified_at is null from public.supplier_business_profiles),
  'updated details require renewed review');
reset role;

select 'ok 1 - Phase 12A supplier business profile ownership, validation and review' as result;
rollback;
