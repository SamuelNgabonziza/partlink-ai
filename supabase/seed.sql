
-- Synthetic local training data. Enable explicitly in the same session. No accounts or stock.
do $$
begin
  if current_setting('partlink.allow_synthetic_seed', true) is distinct from 'on' then
    raise exception 'Synthetic seed requires explicit local session opt-in';
  end if;
end
$$;

insert into partlink_catalogue.revisions (id, revision_date, summary, data_class)
values ('synthetic-phase5b-v1', '2026-11-28', 'SIMULATED local schema sample', 'synthetic');
insert into partlink_catalogue.manufacturers values ('synthetic-phase5b-v1', 'sample', 'Simulated Manufacturer');
insert into partlink_catalogue.device_families values ('synthetic-phase5b-v1', 'sample-family', 'sample', 'Simulated Laptop Family');
insert into partlink_catalogue.device_models values ('synthetic-phase5b-v1', 'sample-model', 'sample-family', 'Simulated Laptop 01');
insert into partlink_catalogue.device_aliases values ('synthetic-phase5b-v1', 'sample-model', 'Sample 01');
insert into partlink_catalogue.configuration_fields values ('synthetic-phase5b-v1', 'sample-model', 'connector', 'Connector width');
insert into partlink_catalogue.configuration_values values
  ('synthetic-phase5b-v1', 'sample-model', 'connector', 'wide'),
  ('synthetic-phase5b-v1', 'sample-model', 'connector', 'narrow');
insert into partlink_catalogue.device_variants values ('synthetic-phase5b-v1', 'wide-model', 'sample-model', 'Wide connector');
insert into partlink_catalogue.variant_conditions values ('synthetic-phase5b-v1', 'sample-model', 'wide-model', 'connector', 'wide');
insert into partlink_catalogue.components values ('synthetic-phase5b-v1', 'touchpad-assembly', 'touchpad', 'assembly', 'Simulated touchpad');
insert into partlink_catalogue.parts (revision_id, id, manufacturer_id, component_id, part_number, name)
values ('synthetic-phase5b-v1', 'sample-part', 'sample', 'touchpad-assembly', 'SIM-T-01', 'Simulated touchpad part');
insert into partlink_catalogue.component_specifications values ('synthetic-phase5b-v1', 'sample-part', 'connector-width', 'wide', null);
insert into partlink_catalogue.evidence_sources (revision_id, id, publisher, title, edition, url, synthetic)
values ('synthetic-phase5b-v1', 'test-source', 'Simulated Manufacturer', 'SIMULATED specification', '1',
  'https://example.invalid/synthetic', true);
insert into partlink_catalogue.compatibility_assertions (revision_id, id, variant_id, part_id, effect)
values ('synthetic-phase5b-v1', 'sample-assertion', 'wide-model', 'sample-part', 'compatible');
insert into partlink_catalogue.assertion_citations values
  ('synthetic-phase5b-v1', 'sample-assertion', 'test-source', 'SIMULATED table 1');
