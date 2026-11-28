
-- Phase 5B migrations run as the project's postgres migration role.
do $$
begin
  if current_user <> 'postgres' then
    raise exception 'PartLink migrations must run as postgres';
  end if;
end
$$;

alter default privileges for role postgres in schema public
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;

create schema partlink_catalogue;
revoke all on schema partlink_catalogue from public, anon, authenticated, service_role;

create domain partlink_catalogue.identifier as text
  check (value ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$');
create domain partlink_catalogue.label as text
  check (length(btrim(value)) between 1 and 240);
create domain partlink_catalogue.release_date as date
  check (value between date '0001-01-01' and date '9999-12-31');

create table partlink_catalogue.revisions (
  id partlink_catalogue.identifier primary key,
  previous_id partlink_catalogue.identifier unique references partlink_catalogue.revisions(id),
  revision_date partlink_catalogue.release_date not null,
  summary text not null check (length(btrim(summary)) between 1 and 2000),
  data_class text not null check (data_class in ('reviewed', 'restricted', 'synthetic')),
  publication_approved_by partlink_catalogue.label,
  redistribution_basis text check (length(btrim(redistribution_basis)) between 1 and 2000),
  frozen_at timestamptz,
  check (id is distinct from previous_id)
);
-- The canonical release history has one root. Synthetic development graphs stay local.
create unique index revisions_single_root on partlink_catalogue.revisions ((true)) where previous_id is null;

create table partlink_catalogue.manufacturers (
  revision_id partlink_catalogue.identifier not null references partlink_catalogue.revisions(id),
  id partlink_catalogue.identifier not null,
  name partlink_catalogue.label not null,
  primary key (revision_id, id)
);

create table partlink_catalogue.device_families (
  revision_id partlink_catalogue.identifier not null,
  id partlink_catalogue.identifier not null,
  manufacturer_id partlink_catalogue.identifier not null,
  name partlink_catalogue.label not null,
  primary key (revision_id, id),
  foreign key (revision_id, manufacturer_id) references partlink_catalogue.manufacturers
);
create index device_families_manufacturer on partlink_catalogue.device_families (revision_id, manufacturer_id);

create table partlink_catalogue.device_models (
  revision_id partlink_catalogue.identifier not null,
  id partlink_catalogue.identifier not null,
  family_id partlink_catalogue.identifier not null,
  name partlink_catalogue.label not null,
  primary key (revision_id, id),
  foreign key (revision_id, family_id) references partlink_catalogue.device_families
);
create index device_models_family on partlink_catalogue.device_models (revision_id, family_id);

create table partlink_catalogue.device_aliases (
  revision_id partlink_catalogue.identifier not null,
  model_id partlink_catalogue.identifier not null,
  alias partlink_catalogue.label not null,
  primary key (revision_id, model_id, alias),
  foreign key (revision_id, model_id) references partlink_catalogue.device_models
);

create table partlink_catalogue.configuration_fields (
  revision_id partlink_catalogue.identifier not null,
  model_id partlink_catalogue.identifier not null,
  id partlink_catalogue.identifier not null,
  label partlink_catalogue.label not null,
  primary key (revision_id, model_id, id),
  foreign key (revision_id, model_id) references partlink_catalogue.device_models
);

create table partlink_catalogue.configuration_values (
  revision_id partlink_catalogue.identifier not null,
  model_id partlink_catalogue.identifier not null,
  field_id partlink_catalogue.identifier not null,
  value partlink_catalogue.label not null,
  primary key (revision_id, model_id, field_id, value),
  foreign key (revision_id, model_id, field_id) references partlink_catalogue.configuration_fields
);

create table partlink_catalogue.device_variants (
  revision_id partlink_catalogue.identifier not null,
  id partlink_catalogue.identifier not null,
  model_id partlink_catalogue.identifier not null,
  name partlink_catalogue.label not null,
  primary key (revision_id, id),
  unique (revision_id, model_id, id),
  foreign key (revision_id, model_id) references partlink_catalogue.device_models
);

create table partlink_catalogue.variant_conditions (
  revision_id partlink_catalogue.identifier not null,
  model_id partlink_catalogue.identifier not null,
  variant_id partlink_catalogue.identifier not null,
  field_id partlink_catalogue.identifier not null,
  value partlink_catalogue.label not null,
  primary key (revision_id, model_id, variant_id, field_id),
  foreign key (revision_id, model_id, variant_id) references partlink_catalogue.device_variants (revision_id, model_id, id),
  foreign key (revision_id, model_id, field_id, value) references partlink_catalogue.configuration_values
);
create index variant_conditions_value on partlink_catalogue.variant_conditions (revision_id, model_id, field_id, value);

create table partlink_catalogue.components (
  revision_id partlink_catalogue.identifier not null references partlink_catalogue.revisions(id),
  id partlink_catalogue.identifier not null,
  category text not null check (category in ('keyboard', 'touchpad')),
  kind text not null check (kind in ('assembly', 'standalone')),
  name partlink_catalogue.label not null,
  primary key (revision_id, id)
);

create table partlink_catalogue.parts (
  revision_id partlink_catalogue.identifier not null,
  id partlink_catalogue.identifier not null,
  manufacturer_id partlink_catalogue.identifier not null,
  component_id partlink_catalogue.identifier not null,
  part_number partlink_catalogue.label not null,
  normalized_part_number text generated always as (upper(regexp_replace(part_number, '[[:space:]-]+', '', 'g'))) stored,
  name partlink_catalogue.label not null,
  notes text check (length(notes) <= 2000),
  primary key (revision_id, id),
  unique (revision_id, manufacturer_id, normalized_part_number),
  check (normalized_part_number <> ''),
  foreign key (revision_id, manufacturer_id) references partlink_catalogue.manufacturers,
  foreign key (revision_id, component_id) references partlink_catalogue.components
);
create index parts_component on partlink_catalogue.parts (revision_id, component_id);

-- Optional hardware specifications for an exact part, scoped to its catalogue revision.
create table partlink_catalogue.component_specifications (
  revision_id partlink_catalogue.identifier not null,
  part_id partlink_catalogue.identifier not null,
  specification_key partlink_catalogue.identifier not null,
  specification_value partlink_catalogue.label not null,
  unit partlink_catalogue.label,
  primary key (revision_id, part_id, specification_key),
  foreign key (revision_id, part_id) references partlink_catalogue.parts
);

create table partlink_catalogue.evidence_sources (
  revision_id partlink_catalogue.identifier not null references partlink_catalogue.revisions(id),
  id partlink_catalogue.identifier not null,
  publisher partlink_catalogue.label not null,
  title partlink_catalogue.label not null,
  edition partlink_catalogue.label not null,
  url text not null check (length(url) <= 2000 and url ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?([/?#][^[:space:]]*)?$'),
  reuse text not null default 'local-only' check (reuse in ('local-only', 'public-approved')),
  permission_basis text check (length(btrim(permission_basis)) between 1 and 2000),
  synthetic boolean not null default false,
  primary key (revision_id, id),
  check (reuse <> 'public-approved' or permission_basis is not null)
);

create table partlink_catalogue.compatibility_assertions (
  revision_id partlink_catalogue.identifier not null,
  id partlink_catalogue.identifier not null,
  variant_id partlink_catalogue.identifier not null,
  part_id partlink_catalogue.identifier not null,
  effect text not null check (effect in ('compatible', 'mismatch')),
  outside_scope text not null default 'unknown' check (outside_scope in ('unknown', 'mismatch')),
  review_status text not null default 'draft' check (review_status in ('draft', 'verified', 'withdrawn')),
  verified_on partlink_catalogue.release_date,
  review_by partlink_catalogue.release_date,
  reviewed_by partlink_catalogue.label,
  decision_basis text check (length(btrim(decision_basis)) between 1 and 2000),
  primary key (revision_id, id),
  foreign key (revision_id, variant_id) references partlink_catalogue.device_variants,
  foreign key (revision_id, part_id) references partlink_catalogue.parts,
  check (effect = 'compatible' or outside_scope = 'unknown'),
  check (review_status <> 'verified' or (verified_on is not null and reviewed_by is not null and decision_basis is not null)),
  check (review_status <> 'withdrawn' or (reviewed_by is not null and decision_basis is not null)),
  check (review_by is null or (verified_on is not null and review_by >= verified_on))
);
create index compatibility_assertions_variant on partlink_catalogue.compatibility_assertions (revision_id, variant_id);
create index compatibility_assertions_part on partlink_catalogue.compatibility_assertions (revision_id, part_id);

create table partlink_catalogue.assertion_citations (
  revision_id partlink_catalogue.identifier not null,
  assertion_id partlink_catalogue.identifier not null,
  source_id partlink_catalogue.identifier not null,
  locator partlink_catalogue.label not null,
  primary key (revision_id, assertion_id, source_id, locator),
  foreign key (revision_id, assertion_id) references partlink_catalogue.compatibility_assertions,
  foreign key (revision_id, source_id) references partlink_catalogue.evidence_sources
);
create index assertion_citations_source on partlink_catalogue.assertion_citations (revision_id, source_id);

create table public.catalogue_releases (
  revision_id text primary key references partlink_catalogue.revisions(id),
  published_at timestamptz not null default now(),
  retired_at timestamptz,
  snapshot jsonb not null,
  check (retired_at is null or retired_at >= published_at),
  check (octet_length(snapshot::text) <= 1048576),
  check (jsonb_typeof(snapshot) = 'object' and (snapshot->>'revisionId' = revision_id) is true
    and (snapshot->'schemaVersion' = '1'::jsonb) is true)
);
create unique index catalogue_releases_active on public.catalogue_releases ((true)) where retired_at is null;
alter table public.catalogue_releases enable row level security;
revoke all on public.catalogue_releases from public, anon, authenticated, service_role;
grant select on public.catalogue_releases to anon, authenticated;
create policy current_catalogue_read on public.catalogue_releases
  for select to anon, authenticated using (retired_at is null);

create function partlink_catalogue.guard_release_history() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Published catalogue release history cannot be deleted' using errcode = '23514';
  end if;
  if old.retired_at is not null or new.retired_at is null
    or (new.revision_id, new.published_at, new.snapshot) is distinct from (old.revision_id, old.published_at, old.snapshot) then
    raise exception 'A catalogue release can only be retired once' using errcode = '23514';
  end if;
  return new;
end
$$;

create trigger guard_release_history before update or delete on public.catalogue_releases
  for each row execute function partlink_catalogue.guard_release_history();

-- Writers hold a shared revision lock until commit. Publication takes the exclusive row lock.
create function partlink_catalogue.require_editable_revision() returns trigger
language plpgsql set search_path = ''
as $$
declare
  target_revision text;
  frozen timestamptz;
begin
  if tg_op = 'UPDATE' and old.revision_id <> new.revision_id then
    raise exception 'Cannot move catalogue rows between revisions' using errcode = '23514';
  end if;
  target_revision := case when tg_op = 'DELETE' then old.revision_id else new.revision_id end;
  select r.frozen_at into frozen from partlink_catalogue.revisions r
    where r.id = target_revision for share;
  if frozen is not null then
    raise exception 'Published catalogue revision % is immutable', target_revision using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

-- These private relations are owned and populated only by a trusted migration/release operator.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'revisions', 'manufacturers', 'device_families', 'device_models', 'device_aliases',
    'configuration_fields', 'configuration_values', 'device_variants', 'variant_conditions',
    'components', 'parts', 'component_specifications', 'evidence_sources', 'compatibility_assertions', 'assertion_citations'
  ] loop
    execute format('alter table partlink_catalogue.%I enable row level security', table_name);
    if table_name <> 'revisions' then
      execute format('create trigger require_editable_revision before insert or update or delete on partlink_catalogue.%I for each row execute function partlink_catalogue.require_editable_revision()', table_name);
    end if;
  end loop;
end
$$;

create function partlink_catalogue.require_editable_revision_metadata() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.frozen_at is not null then
    raise exception 'Published catalogue revision metadata is immutable' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;

create trigger require_editable_revision_metadata before update or delete on partlink_catalogue.revisions
  for each row execute function partlink_catalogue.require_editable_revision_metadata();

create function partlink_catalogue.publish_revision(target text) returns void
language plpgsql set search_path = ''
as $$
declare
  revision partlink_catalogue.revisions%rowtype;
  release_snapshot jsonb;
begin
  select * into strict revision from partlink_catalogue.revisions where id = target for update;
  if revision.data_class <> 'reviewed' or revision.frozen_at is not null
    or revision.publication_approved_by is null or revision.redistribution_basis is null
    or revision.revision_date > (now() at time zone 'UTC')::date then
    raise exception 'Revision is not eligible for publication' using errcode = '23514';
  end if;
  if revision.previous_id is not null and not exists (
    select 1 from partlink_catalogue.revisions p
    join public.catalogue_releases r on r.revision_id = p.id
    where p.id = revision.previous_id and p.revision_date <= revision.revision_date
  ) then
    raise exception 'Previous revision must have been published on an earlier or equal date' using errcode = '23514';
  end if;
  if exists (
    select 1 from partlink_catalogue.configuration_fields f where f.revision_id = target
      and not exists (select 1 from partlink_catalogue.configuration_values v
        where (v.revision_id, v.model_id, v.field_id) = (f.revision_id, f.model_id, f.id))
  ) then
    raise exception 'A configuration field has no allowed values' using errcode = '23514';
  end if;
  -- Reject the whole revision if an undecided or restricted assertion would otherwise be hidden.
  if exists (
    select 1 from partlink_catalogue.compatibility_assertions a
    where a.revision_id = target and a.review_status <> 'withdrawn' and (
      a.review_status <> 'verified' or a.verified_on > revision.revision_date
      or not exists (select 1 from partlink_catalogue.assertion_citations c
        where (c.revision_id, c.assertion_id) = (a.revision_id, a.id))
      or exists (select 1 from partlink_catalogue.assertion_citations c
        join partlink_catalogue.evidence_sources s on (s.revision_id, s.id) = (c.revision_id, c.source_id)
        where (c.revision_id, c.assertion_id) = (a.revision_id, a.id)
          and (s.reuse <> 'public-approved' or s.synthetic))
    )
  ) then
    raise exception 'Revision contains unreviewed or nonredistributable compatibility evidence' using errcode = '23514';
  end if;

  with recursive ancestry as (
    select id, previous_id, revision_date, summary, 0 as depth
      from partlink_catalogue.revisions where id = target
    union all
    select p.id, p.previous_id, p.revision_date, p.summary, a.depth + 1
      from ancestry a join partlink_catalogue.revisions p on p.id = a.previous_id
  ), verified as (
    select * from partlink_catalogue.compatibility_assertions where revision_id = target and review_status = 'verified'
  )
  select jsonb_build_object(
    'schemaVersion', 1, 'revisionId', target,
    'revisions', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', id, 'previousId', previous_id, 'date', to_char(revision_date, 'YYYY-MM-DD'), 'summary', summary)) order by depth desc) from ancestry),
    'manufacturers', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by id)
      from partlink_catalogue.manufacturers where revision_id = target), '[]'),
    'families', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'manufacturerId', manufacturer_id, 'name', name) order by id)
      from partlink_catalogue.device_families where revision_id = target), '[]'),
    'models', coalesce((select jsonb_agg(jsonb_build_object(
      'id', m.id, 'familyId', m.family_id, 'name', m.name,
      'aliases', coalesce((select jsonb_agg(a.alias order by a.alias) from partlink_catalogue.device_aliases a
        where (a.revision_id, a.model_id) = (m.revision_id, m.id)), '[]'),
      'fields', coalesce((select jsonb_agg(jsonb_build_object(
        'id', f.id, 'label', f.label, 'values', (select jsonb_agg(v.value order by v.value)
          from partlink_catalogue.configuration_values v where (v.revision_id, v.model_id, v.field_id) = (f.revision_id, f.model_id, f.id))
        ) order by f.id) from partlink_catalogue.configuration_fields f
        where (f.revision_id, f.model_id) = (m.revision_id, m.id)), '[]')
      ) order by m.id) from partlink_catalogue.device_models m where m.revision_id = target), '[]'),
    'variants', coalesce((select jsonb_agg(jsonb_build_object(
      'id', v.id, 'modelId', v.model_id, 'name', v.name,
      'conditions', coalesce((select jsonb_agg(jsonb_build_object('fieldId', c.field_id, 'value', c.value) order by c.field_id)
        from partlink_catalogue.variant_conditions c where (c.revision_id, c.model_id, c.variant_id) = (v.revision_id, v.model_id, v.id)), '[]')
      ) order by v.id) from partlink_catalogue.device_variants v where v.revision_id = target), '[]'),
    'components', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'category', category, 'kind', kind, 'name', name) order by id)
      from partlink_catalogue.components where revision_id = target), '[]'),
    'parts', coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'manufacturerId', manufacturer_id, 'componentId', component_id, 'partNumber', part_number, 'name', name) order by id)
      from partlink_catalogue.parts where revision_id = target), '[]'),
    'sources', coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'publisher', s.publisher, 'title', s.title, 'edition', s.edition, 'url', s.url, 'reuse', s.reuse) order by s.id)
      from partlink_catalogue.evidence_sources s where s.revision_id = target and exists (
        select 1 from partlink_catalogue.assertion_citations c join verified a on (a.revision_id, a.id) = (c.revision_id, c.assertion_id)
        where (c.revision_id, c.source_id) = (s.revision_id, s.id))), '[]'),
    'assertions', coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id, 'variantId', a.variant_id, 'partId', a.part_id, 'effect', a.effect, 'outsideScope', a.outside_scope,
      'decisionBasis', a.decision_basis,
      'verification', jsonb_strip_nulls(jsonb_build_object('status', a.review_status,
        'verifiedOn', to_char(a.verified_on, 'YYYY-MM-DD'), 'reviewBy', to_char(a.review_by, 'YYYY-MM-DD'))),
      'citations', (select jsonb_agg(jsonb_build_object('sourceId', c.source_id, 'locator', c.locator) order by c.source_id, c.locator)
        from partlink_catalogue.assertion_citations c where (c.revision_id, c.assertion_id) = (a.revision_id, a.id))
      ) order by a.id) from verified a), '[]')
  ) into release_snapshot;

  update public.catalogue_releases set retired_at = statement_timestamp() where retired_at is null;
  insert into public.catalogue_releases (revision_id, published_at, snapshot)
    values (target, statement_timestamp(), release_snapshot);
  update partlink_catalogue.revisions set frozen_at = statement_timestamp() where id = target;
end;
$$;

revoke all on all tables in schema partlink_catalogue from public, anon, authenticated, service_role;
revoke all on all functions in schema partlink_catalogue from public, anon, authenticated, service_role;
