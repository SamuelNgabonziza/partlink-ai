begin;
insert into auth.users (id) values
  ('10000000-0000-0000-0000-000000000001'), ('20000000-0000-0000-0000-000000000002');

set local role anon;
do $$ begin
  if has_table_privilege(current_user, 'public.catalogue_imports', 'SELECT')
     or has_any_column_privilege(current_user, 'public.catalogue_imports', 'INSERT') then
    raise exception 'Guest can access catalogue imports';
  end if;
end $$;
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001","is_anonymous":false}';
insert into public.catalogue_imports (manufacturer, model, part_number, category, attributes, source_label, rights, original_row)
values ('Synthetic Maker', 'R14', 'TP-101', 'touchpad', '{"connector":"wide"}', 'Fixture list', 'synthetic', '{"line":2,"headings":["Part"],"cells":["TP-101"]}');
do $$ begin
  if not row_security_active('public.catalogue_imports') or (select count(*) from public.catalogue_imports) <> 1 then
    raise exception 'Owner read failed or RLS disabled';
  end if;
  begin
    insert into public.catalogue_imports (manufacturer, model, part_number, category, attributes, source_label, rights, original_row)
    values ('Synthetic Maker', 'r-14', 'TP101', 'touchpad', '{}', 'Competing list', 'synthetic', '{"line":2,"headings":["Part"],"cells":["TP-101"]}');
    raise exception 'Normalized duplicate was accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.catalogue_imports (manufacturer, model, part_number, category, attributes, source_label, rights, original_row)
    values ('Synthetic Maker','R14','TP-2','touchpad','{"nested":{}}','Fixture','synthetic','{"line":2,"headings":["Part"],"cells":["TP-2"]}');
    raise exception 'Malformed attributes were accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.catalogue_imports (manufacturer, model, part_number, category, attributes, source_label, rights, original_row)
    values ('Synthetic Maker','R14','TP-2','touchpad','{}','Fixture','synthetic','{"line":2,"headings":["Part"],"cells":[2]}');
    raise exception 'Malformed provenance was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.catalogue_imports (owner_id, manufacturer, model, part_number, category, attributes, source_label, rights, original_row)
    values ('20000000-0000-0000-0000-000000000002','Synthetic Maker','R14','TP-2','touchpad','{}','Fixture','synthetic', '{"line":2,"headings":["Part"],"cells":["TP-101"]}');
    raise exception 'Explicit owner was accepted';
  exception when insufficient_privilege then null;
  end;
  if has_table_privilege(current_user, 'public.catalogue_imports', 'UPDATE, DELETE') then
    raise exception 'Unexpected direct mutation permission';
  end if;
end $$;

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-000000000002","is_anonymous":false}';
do $$ begin
  if exists (select 1 from public.catalogue_imports) then raise exception 'Cross-account catalogue leak'; end if;
end $$;
insert into public.catalogue_imports (manufacturer, model, part_number, category, attributes, source_label, rights, original_row)
values ('Synthetic Maker', 'R14', 'TP-101', 'touchpad', '{}', 'Owner B copy', 'synthetic', '{"line":2,"headings":["Part"],"cells":["TP-101"]}');
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-000000000002","is_anonymous":true}';
do $$ begin
  if exists (select 1 from public.catalogue_imports) then raise exception 'Anonymous account read succeeded'; end if;
  begin
    insert into public.catalogue_imports (manufacturer, model, part_number, category, attributes, source_label, rights, original_row)
    values ('Synthetic Maker', 'R14', 'TP-2', 'touchpad', '{}', 'Guest', 'synthetic', '{"line":2,"headings":["Part"],"cells":["TP-101"]}');
    raise exception 'Anonymous account insert was accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.catalogue_releases) then raise exception 'Private imports reached public releases'; end if;
end $$;
rollback;
select 'ok 1 - Phase 9A private catalogue ownership and duplicate checks' as result;
