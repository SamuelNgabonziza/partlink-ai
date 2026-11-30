-- Private snapshots for the local-first workspace. Demo catalogue references are never published.
create table public.workspace_records (
  owner_id uuid not null default auth.uid() references public.profiles(user_id) on delete cascade,
  kind text not null check (kind in ('repair', 'device', 'preferences')),
  record_id text not null check (record_id ~ '^[a-zA-Z0-9_-]{1,100}$'),
  revision integer not null check (revision > 0),
  last_operation uuid not null,
  payload jsonb,
  updated_at timestamptz not null default statement_timestamp(),
  primary key (owner_id, kind, record_id),
  check (kind <> 'preferences' or record_id = 'defaults'),
  check (payload is null or (jsonb_typeof(payload) = 'object' and
    payload @> '{"version":1}' and octet_length(payload::text) <= 32000))
);
create index workspace_records_active on public.workspace_records (owner_id, kind, record_id) where payload is not null;
alter table public.workspace_records enable row level security;
revoke all on public.workspace_records from public, anon, authenticated, service_role;
grant select on public.workspace_records to authenticated;
grant insert (kind, record_id, revision, last_operation, payload),
  update (revision, last_operation, payload) on public.workspace_records to authenticated;
create policy workspace_records_owner on public.workspace_records for all to authenticated
  using (owner_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true')
  with check (owner_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true');
create trigger touch_updated_at before update on public.workspace_records
  for each row execute function partlink_internal.touch_updated_at();

-- Each write commits a complete aggregate, or returns the current version without changing it.
-- A tombstone retains revision/idempotency state while dropping all user content.
create function public.sync_workspace_record(
  account uuid, record_kind text, record_key text, base_revision integer, operation_id uuid, workspace_payload jsonb
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  saved public.workspace_records%rowtype;
  applied boolean := false;
begin
  if actor is null or actor is distinct from account or auth.jwt()->>'is_anonymous' = 'true' then
    raise insufficient_privilege using message = 'Account session changed';
  end if;
  if base_revision is null or base_revision < 0 or base_revision >= 2147483647 or operation_id is null then
    raise invalid_parameter_value using message = 'Invalid workspace revision or operation ID';
  end if;
  if base_revision = 0 and workspace_payload is not null then
    insert into public.workspace_records (kind, record_id, revision, last_operation, payload)
    values (record_kind, record_key, 1, operation_id, workspace_payload)
    on conflict (owner_id, kind, record_id) do nothing returning * into saved;
    applied := found;
  elsif base_revision > 0 then
    update public.workspace_records
    set revision = revision + 1, last_operation = operation_id, payload = workspace_payload
    where owner_id = actor and kind = record_kind and record_id = record_key
      and revision = base_revision and last_operation <> operation_id
    returning * into saved;
    applied := found;
  end if;
  if not applied then
    select * into saved from public.workspace_records
      where owner_id = actor and kind = record_kind and record_id = record_key;
    applied := found and saved.last_operation = operation_id and saved.revision = base_revision + 1
      and saved.payload is not distinct from workspace_payload;
  end if;
  return jsonb_build_object(
    'status', case when applied then 'saved' else 'conflict' end,
    'record', case when saved.record_id is not null then
      jsonb_build_object('kind', saved.kind, 'record_id', saved.record_id,
        'revision', saved.revision, 'payload', saved.payload, 'updated_at', saved.updated_at) end
  );
end
$$;
revoke all on function public.sync_workspace_record(uuid, text, text, integer, uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.sync_workspace_record(uuid, text, text, integer, uuid, jsonb) to authenticated;
