begin;
select plan(16);

-- ADR 020: a dated document type appears once per client and half-year, every other type once.

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Org A');

insert into public.clients (id, organization_id, legal_name, cui, stage) values
  ('c1c1c1c1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Client', '1590082', 'client');

create or replace function pg_temp.this_half()
returns smallint language sql as $$
  select (extract(year from now() at time zone 'Europe/Bucharest')::integer * 10
    + case when extract(month from now() at time zone 'Europe/Bucharest') <= 6 then 1 else 2 end)::smallint;
$$;

create or replace function pg_temp.halves_before(period smallint, count integer)
returns smallint language sql as $$
  select ((period / 10 * 2 + period % 10 - 1 - count) / 2 * 10
    + (period / 10 * 2 + period % 10 - 1 - count) % 2 + 1)::smallint;
$$;

select throws_ok(
  $$ insert into public.client_documents (organization_id, client_id, type_key, title, document_group, period)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'fire_registers', 'Registre', 'fire_safety_set', 20262) $$,
  '23514',
  null,
  'a type that is not dated carries no period'
);

select throws_ok(
  $$ insert into public.client_documents (organization_id, client_id, type_key, title, document_group)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'fire_annual_report', 'Raport', 'fire_safety_set') $$,
  '23514',
  null,
  'a dated type always carries its period'
);

select throws_ok(
  $$ insert into public.client_documents (organization_id, client_id, type_key, title, document_group, period)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'fire_annual_report', 'Raport', 'fire_safety_set', 2026) $$,
  '23514',
  null,
  'a period is a half-year, not a bare year'
);

select throws_ok(
  $$ insert into public.client_documents (organization_id, client_id, type_key, title, document_group, period)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'fire_annual_report', 'Raport', 'fire_safety_set', 20260) $$,
  '23514',
  null,
  'a period ends in its half, 1 or 2, not 0'
);

select throws_ok(
  $$ insert into public.client_documents (organization_id, client_id, type_key, title, document_group, period)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'fire_annual_report', 'Raport', 'fire_safety_set', 20263) $$,
  '23514',
  null,
  'a year has two halves'
);

select throws_ok(
  $$ insert into public.client_documents (organization_id, client_id, type_key, title, document_group, period)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'fire_annual_report', 'Raport', 'fire_safety_set', 19992) $$,
  '23514',
  null,
  'a period is of a year from 2000 to 2100'
);

select lives_ok(
  $$ insert into public.client_documents (id, organization_id, client_id, type_key, title, document_group, period) values
       ('d1d1d1d1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'fire_annual_report', 'Raport', 'fire_safety_set', pg_temp.this_half()),
       ('d1d1d1d1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'fire_annual_report', 'Raport', 'fire_safety_set', pg_temp.halves_before(pg_temp.this_half(), 1)) $$,
  'a dated type appears once for each period'
);

select throws_ok(
  $$ insert into public.client_documents (organization_id, client_id, type_key, title, document_group, period)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'fire_annual_report', 'Raport', 'fire_safety_set', pg_temp.this_half()) $$,
  '23505',
  null,
  'a dated type appears once in the same period'
);

insert into public.client_documents (id, organization_id, client_id, type_key, title, document_group) values
  ('d1d1d1d1-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'fire_registers', 'Registre', 'fire_safety_set');

select throws_ok(
  $$ insert into public.client_documents (organization_id, client_id, type_key, title, document_group)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'fire_registers', 'Registre', 'fire_safety_set') $$,
  '23505',
  null,
  'a type that is not dated still appears once'
);

select from public.register_built_in_template_version('fire_annual_report', 'Raport', 'built-in/fire_annual_report/1.docx', repeat('1', 64), 'correction', null);

insert into public.document_revisions (organization_id, document_id, revision, docx_path, template_version_id)
select '11111111-0000-4000-8000-000000000001', d.id, 1,
  '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/' || d.id || '/1.docx',
  (select id from public.document_template_versions where sha256 = repeat('1', 64))
from public.client_documents d
where d.client_id = 'c1c1c1c1-0000-4000-8000-000000000001' and d.type_key = 'fire_annual_report';

insert into public.document_revisions (organization_id, document_id, revision, docx_path) values
  ('11111111-0000-4000-8000-000000000001', 'd1d1d1d1-0000-4000-8000-000000000003', 1,
   '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/d1d1d1d1-0000-4000-8000-000000000003/1.docx');

select is(
  (select fire_safety_generated_type_keys from public.client_list where id = 'c1c1c1c1-0000-4000-8000-000000000001'),
  array['fire_annual_report', 'fire_registers'],
  'the clients list counts the report once, though two half-years have one'
);

delete from public.document_revisions where document_id = 'd1d1d1d1-0000-4000-8000-000000000001';
delete from public.client_documents where id = 'd1d1d1d1-0000-4000-8000-000000000001';

select is(
  (select fire_safety_generated_type_keys from public.client_list where id = 'c1c1c1c1-0000-4000-8000-000000000001'),
  array['fire_annual_report', 'fire_registers'],
  'the report on the half-year that ended last counts while the current one runs'
);

insert into public.client_documents (id, organization_id, client_id, type_key, title, document_group, period) values
  ('d1d1d1d1-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'fire_annual_report', 'Raport', 'fire_safety_set', pg_temp.halves_before(pg_temp.this_half(), 2));

insert into public.document_revisions (organization_id, document_id, revision, docx_path, template_version_id) values
  ('11111111-0000-4000-8000-000000000001', 'd1d1d1d1-0000-4000-8000-000000000004', 1,
   '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/d1d1d1d1-0000-4000-8000-000000000004/1.docx',
   (select id from public.document_template_versions where sha256 = repeat('1', 64)));

select from public.register_built_in_template_version('fire_annual_report', 'Raport', 'built-in/fire_annual_report/2.docx', repeat('2', 64), 'correction', 'Corectură.');

select results_eq(
  $$ select document_id from public.documents_behind where client_id = 'c1c1c1c1-0000-4000-8000-000000000001' $$,
  $$ values ('d1d1d1d1-0000-4000-8000-000000000002'::uuid) $$,
  'only the newest period of a dated type is behind its template'
);

select is(
  (select count(*)::integer from public.client_documents
   where client_id = 'c1c1c1c1-0000-4000-8000-000000000001' and type_key = 'fire_annual_report'),
  2,
  'the earlier half-years stay beside the newest'
);

delete from public.document_revisions where document_id = 'd1d1d1d1-0000-4000-8000-000000000002';
delete from public.client_documents where id = 'd1d1d1d1-0000-4000-8000-000000000002';

select is(
  (select fire_safety_generated_type_keys from public.client_list where id = 'c1c1c1c1-0000-4000-8000-000000000001'),
  array['fire_registers'],
  'a report two half-years old does not count'
);

select is(
  (select applies_when from public.built_in_document_types() where type_key = 'fire_annual_report'),
  'always',
  'the evaluation report applies to every client, whatever its headcount'
);

select is(
  array[pg_temp.halves_before(20261::smallint, 1), pg_temp.halves_before(20262::smallint, 1), pg_temp.halves_before(20261::smallint, 2)],
  array[20252, 20261, 20251]::smallint[],
  'the half-years before count back across a year'
);

select * from finish();
rollback;
