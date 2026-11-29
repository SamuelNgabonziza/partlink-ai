
create schema partlink_internal;
revoke all on schema partlink_internal from public, anon, authenticated, service_role;

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  display_name text not null check (length(btrim(display_name)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.account_roles (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  role text not null check (role in ('consumer', 'technician', 'supplier')),
  assigned_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.user_preferences (
  user_id uuid primary key references public.profiles(user_id) on delete cascade default auth.uid(),
  currency text not null default 'UGX' check (currency ~ '^[A-Z]{3}$'),
  preferred_component text check (preferred_component in ('keyboard', 'touchpad')),
  history_opt_in boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.saved_devices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(user_id) on delete cascade default auth.uid(),
  catalogue_revision text not null references public.catalogue_releases(revision_id),
  model_id text not null,
  label text not null check (length(btrim(label)) between 1 and 100),
  configuration jsonb not null default '{}' check (jsonb_typeof(configuration) = 'object' and octet_length(configuration::text) <= 4096),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (catalogue_revision, model_id) references partlink_catalogue.device_models
);
create index saved_devices_owner on public.saved_devices (owner_id, created_at desc, id);
create index saved_devices_model on public.saved_devices (catalogue_revision, model_id);

create table public.repair_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(user_id) on delete cascade default auth.uid(),
  title text not null check (length(btrim(title)) between 1 and 160),
  status text not null default 'draft' check (status in ('draft', 'in-progress', 'completed', 'cancelled')),
  saved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  unique (owner_id, id),
  check ((closed_at is not null) = (status in ('completed', 'cancelled')))
);
create index repair_jobs_history on public.repair_jobs (owner_id, updated_at desc, id);

create table public.device_identifications (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  job_id uuid not null,
  input_method text not null check (input_method in ('typed', 'local-ocr')),
  catalogue_revision text references public.catalogue_releases(revision_id),
  model_id text,
  configuration jsonb not null default '{}' check (jsonb_typeof(configuration) = 'object' and octet_length(configuration::text) <= 4096),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, job_id, id),
  foreign key (owner_id, job_id) references public.repair_jobs (owner_id, id) on delete cascade,
  foreign key (catalogue_revision, model_id) references partlink_catalogue.device_models match full
);
create index device_identifications_model on public.device_identifications (catalogue_revision, model_id);

create table public.compatibility_assessments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  job_id uuid not null,
  identification_id uuid not null,
  catalogue_revision text not null references public.catalogue_releases(revision_id),
  requested_model text not null check (length(btrim(requested_model)) between 1 and 160),
  model_id text,
  part_id text,
  configuration jsonb not null check (jsonb_typeof(configuration) = 'object' and octet_length(configuration::text) <= 4096),
  verdict text not null check (verdict in (
    'documented-compatible', 'conditional-compatibility', 'documented-mismatch',
    'insufficient-information', 'conflicting-evidence', 'unsupported-device'
  )),
  decision_basis text not null check (length(btrim(decision_basis)) between 1 and 4000),
  evaluated_on date not null check (isfinite(evaluated_on)),
  created_at timestamptz not null default now(),
  foreign key (owner_id, job_id, identification_id) references public.device_identifications (owner_id, job_id, id) on delete cascade,
  foreign key (catalogue_revision, model_id) references partlink_catalogue.device_models,
  foreign key (catalogue_revision, part_id) references partlink_catalogue.parts,
  check (verdict not in ('documented-compatible', 'documented-mismatch') or (model_id is not null and part_id is not null))
);
create index compatibility_assessments_identification on public.compatibility_assessments (owner_id, job_id, identification_id, created_at desc);
create index compatibility_assessments_model on public.compatibility_assessments (catalogue_revision, model_id);
create index compatibility_assessments_part on public.compatibility_assessments (catalogue_revision, part_id);

create table public.repair_quotations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  job_id uuid not null,
  currency text not null default 'UGX' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'draft' check (status in ('draft', 'issued', 'expired', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, job_id) references public.repair_jobs (owner_id, id) on delete cascade
);
create index repair_quotations_job on public.repair_quotations (owner_id, job_id, created_at desc, id);

create table public.quotation_line_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  quotation_id uuid not null,
  kind text not null check (kind in ('part', 'labour', 'shipping', 'other')),
  description text not null check (length(btrim(description)) between 1 and 240),
  quantity integer not null check (quantity between 1 and 10000),
  unit_cost_minor bigint not null check (unit_cost_minor between 0 and 900000000000),
  unit_charge_minor bigint not null check (unit_charge_minor between 0 and 900000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (owner_id, quotation_id) references public.repair_quotations (owner_id, id) on delete cascade
);
create index quotation_line_items_quote on public.quotation_line_items (owner_id, quotation_id);

create function partlink_internal.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := statement_timestamp();
  return new;
end
$$;

create function partlink_internal.set_job_closed_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.status not in ('completed', 'cancelled') then
    new.closed_at := null;
  elsif tg_op = 'INSERT' or new.status is distinct from old.status then
    new.closed_at := statement_timestamp();
  end if;
  return new;
end
$$;

create trigger set_job_closed_at before insert or update of status on public.repair_jobs
  for each row execute function partlink_internal.set_job_closed_at();

-- Build the same ownership rule on each private relation. Column grants below define mutations.
do $$
declare
  target record;
begin
  for target in select * from (values
    ('profiles', 'user_id', true), ('account_roles', 'user_id', false),
    ('user_preferences', 'user_id', true), ('saved_devices', 'owner_id', true),
    ('repair_jobs', 'owner_id', true), ('device_identifications', 'owner_id', true),
    ('compatibility_assessments', 'owner_id', false), ('repair_quotations', 'owner_id', true),
    ('quotation_line_items', 'owner_id', true)
  ) as t(table_name, owner_column, touch_timestamp) loop
    execute format('alter table public.%I enable row level security', target.table_name);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', target.table_name);
    execute format('grant select on public.%I to authenticated', target.table_name);
    execute format('create policy owner_only on public.%I for all to authenticated using (%I = (select auth.uid())) with check (%I = (select auth.uid()))',
      target.table_name, target.owner_column, target.owner_column);
    execute format($policy$create policy permanent_account on public.%I as restrictive for all to authenticated
      using ((select auth.jwt()->>'is_anonymous') is distinct from 'true')
      with check ((select auth.jwt()->>'is_anonymous') is distinct from 'true')$policy$, target.table_name);
    if target.touch_timestamp then
      execute format('create trigger touch_updated_at before update on public.%I for each row execute function partlink_internal.touch_updated_at()', target.table_name);
    end if;
  end loop;
end
$$;

-- Prevent saved-device writes until the owner opts in. Reads and deletions remain available after opt-out.
create policy saved_devices_opt_in_insert on public.saved_devices as restrictive for insert to authenticated
  with check (exists (select 1 from public.user_preferences p where p.user_id = (select auth.uid()) and p.history_opt_in));
create policy saved_devices_opt_in_update on public.saved_devices as restrictive for update to authenticated
  with check (exists (select 1 from public.user_preferences p where p.user_id = (select auth.uid()) and p.history_opt_in));

-- Identifications and saved devices may attach only to the currently published catalogue on new writes.
create policy saved_devices_current_release on public.saved_devices as restrictive for insert to authenticated
  with check (exists (select 1 from public.catalogue_releases r where r.revision_id = catalogue_revision));
create policy identification_current_release on public.device_identifications as restrictive for insert to authenticated
  with check (catalogue_revision is null or exists (select 1 from public.catalogue_releases r where r.revision_id = catalogue_revision));
create policy identification_current_release_update on public.device_identifications as restrictive for update to authenticated
  with check (catalogue_revision is null or exists (select 1 from public.catalogue_releases r where r.revision_id = catalogue_revision));

grant insert (display_name), update (display_name) on public.profiles to authenticated;
grant insert (currency, preferred_component, history_opt_in), update (currency, preferred_component, history_opt_in),
  delete on public.user_preferences to authenticated;
grant insert (id, catalogue_revision, model_id, label, configuration), update (label, configuration),
  delete on public.saved_devices to authenticated;
grant insert (id, title, status, saved), update (title, status, saved), delete on public.repair_jobs to authenticated;
grant insert (id, job_id, input_method, catalogue_revision, model_id, configuration),
  update (input_method, catalogue_revision, model_id, configuration), delete on public.device_identifications to authenticated;
grant insert (id, job_id, currency, status), update (status), delete on public.repair_quotations to authenticated;
grant insert (id, quotation_id, kind, description, quantity, unit_cost_minor, unit_charge_minor),
  update (kind, description, quantity, unit_cost_minor, unit_charge_minor), delete on public.quotation_line_items to authenticated;

revoke all on all functions in schema partlink_internal from public, anon, authenticated, service_role;
