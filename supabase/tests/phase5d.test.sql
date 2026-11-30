begin;
insert into auth.users (id) values
  ('10000000-0000-0000-0000-000000000001'), ('20000000-0000-0000-0000-000000000002');
insert into public.profiles (user_id, display_name) values
  ('10000000-0000-0000-0000-000000000001', 'Synthetic A'), ('20000000-0000-0000-0000-000000000002', 'Synthetic B');

set local role anon;
do $$
begin
  if has_table_privilege(current_user, 'public.workspace_records', 'SELECT') or
     has_function_privilege(current_user, 'public.sync_workspace_record(uuid,text,text,integer,uuid,jsonb)', 'EXECUTE') then
    raise exception 'Unverified anonymous callers have access';
  end if;
end
$$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-000000000001","is_anonymous":false}', true);
do $$
declare
  actor constant uuid := '10000000-0000-0000-0000-000000000001';
  other constant uuid := '20000000-0000-0000-0000-000000000002';
  first_op constant uuid := '30000000-0000-0000-0000-000000000003';
  second_op constant uuid := '40000000-0000-0000-0000-000000000004';
  deletion constant uuid := '50000000-0000-0000-0000-000000000005';
  draft constant jsonb := '{"version":1,"job":{"draft":{"quote":{"unitCost":"12000","partsCharge":"20000"}}}}';
  updated constant jsonb := '{"version":1,"job":{"draft":{"quote":{"unitCost":"12000","partsCharge":"24000"}}}}';
  response jsonb;
begin
  response := public.sync_workspace_record(actor, 'repair', 'draft', 0, first_op, draft);
  if response->>'status' <> 'saved' or response->'record'->>'revision' <> '1' then raise exception 'Create failed'; end if;
  if public.sync_workspace_record(actor, 'repair', 'draft', 0, first_op, draft) is distinct from response then
    raise exception 'Replay was not idempotent';
  end if;
  if public.sync_workspace_record(actor, 'repair', 'draft', 0, gen_random_uuid(), updated)->>'status' <> 'conflict' then
    raise exception 'Create duplicate overwrote an existing job';
  end if;
  begin
    perform public.sync_workspace_record(actor, 'repair', 'draft', 1, second_op, '{"invalid":"draft"}');
    raise exception 'Invalid record accepted';
  exception when check_violation then null;
  end;
  if not exists (select from public.workspace_records where record_id = 'draft' and revision = 1 and payload = draft) then
    raise exception 'Failed write damaged the aggregate';
  end if;
  if public.sync_workspace_record(actor, 'repair', 'draft', 1, second_op, updated)->>'status' <> 'saved' then
    raise exception 'Update failed';
  end if;
  if public.sync_workspace_record(actor, 'repair', 'draft', 1, gen_random_uuid(), draft)->>'status' <> 'conflict' then
    raise exception 'A stale edit replaced the current revision';
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', other, 'is_anonymous', false)::text, true);
  if exists (select from public.workspace_records) then raise exception 'Other accounts can read the repair'; end if;
  update public.workspace_records set payload = updated where record_id = 'draft';
  if found then raise exception 'Other accounts can mutate the repair'; end if;
  begin
    perform public.sync_workspace_record(actor, 'repair', 'draft', 2, deletion, null);
    raise exception 'Other accounts can impersonate the owner';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', actor, 'is_anonymous', true)::text, true);
  if exists (select from public.workspace_records) then raise exception 'Anonymous Auth sessions can read the repair'; end if;
  begin
    perform public.sync_workspace_record(actor, 'repair', 'draft', 2, deletion, null);
    raise exception 'Anonymous Auth sessions can write';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', actor, 'is_anonymous', false)::text, true);
  response := public.sync_workspace_record(actor, 'repair', 'draft', 2, deletion, null);
  if response->>'status' <> 'saved' or response->'record'->'payload' <> 'null'::jsonb then raise exception 'Deletion did not remove content'; end if;
  if public.sync_workspace_record(actor, 'repair', 'draft', 2, deletion, null) is distinct from response then
    raise exception 'Delete replay changed the row';
  end if;
  if public.sync_workspace_record(actor, 'repair', 'draft', 0, gen_random_uuid(), draft)->>'status' <> 'conflict' then
    raise exception 'Old import resurrected a deleted job';
  end if;
end
$$;

select 'ok 1 - Phase 5D workspace isolation, atomicity, conflicts, replay and deletion' as result;
rollback;
