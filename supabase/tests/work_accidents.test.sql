begin;
select plan(25);

insert into auth.users (id, email, raw_app_meta_data) values
  ('9a100000-0000-4000-8000-000000000001', 'accident-owner@example.test', '{"provider":"email"}'),
  ('9a100000-0000-4000-8000-000000000002', 'accident-specialist@example.test', '{"provider":"email"}'),
  ('9a100000-0000-4000-8000-000000000003', 'other-accident-owner@example.test', '{"provider":"email"}');
insert into public.organizations (id, name) values
  ('9a200000-0000-4000-8000-000000000001', 'Rapid Livrări'),
  ('9a200000-0000-4000-8000-000000000002', 'Imobiliara Nord');
insert into public.organization_members (user_id, organization_id, role) values
  ('9a100000-0000-4000-8000-000000000001', '9a200000-0000-4000-8000-000000000001', 'owner'),
  ('9a100000-0000-4000-8000-000000000002', '9a200000-0000-4000-8000-000000000001', 'specialist'),
  ('9a100000-0000-4000-8000-000000000003', '9a200000-0000-4000-8000-000000000002', 'owner');
insert into public.clients (id, organization_id, legal_name, cui, stage) values
  ('9a300000-0000-4000-8000-000000000001', '9a200000-0000-4000-8000-000000000001', 'Rapid Livrări S.R.L.', '1590082', 'client'),
  ('9a300000-0000-4000-8000-000000000002', '9a200000-0000-4000-8000-000000000002', 'Imobiliara Nord S.R.L.', '14399840', 'client');
insert into public.employees (id, organization_id, client_id, first_name, last_name, job_title, hired_at)
values ('9a400000-0000-4000-8000-000000000002', '9a200000-0000-4000-8000-000000000002', '9a300000-0000-4000-8000-000000000002', 'Ana', 'Dumitrescu', 'Curier', '2025-01-01');

create function pg_temp.act_as(user_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'app_metadata', '{"provider":"email"}'::jsonb)::text, true);
$$;
create function pg_temp.new_case(victims jsonb) returns uuid language sql as $$
  select public.save_work_accident('9a300000-0000-4000-8000-000000000001', null,
    '{"kind":"accident","occurred_at":"2026-12-07T10:00:00+02:00","outside_company_name":"Rapid Livrări S.R.L.","outside_address":"Strada Atelierului 10","description":"S-a produs o cădere.","suggested_route":"commission","start":"event"}',
    victims, null);
$$;
create function pg_temp.case_id() returns uuid language sql stable as $$ select id from public.work_accident_cases limit 1 $$;
create function pg_temp.path_of(file_id uuid) returns text language sql stable as $$
  select storage_path from public.work_accident_evidence_files where id = file_id;
$$;
create function pg_temp.send_communication(files uuid[]) returns uuid language sql as $$
  select public.add_work_accident_sending('9a300000-0000-4000-8000-000000000001', id, updated_at,
    '{"step":"communication","sent_on":"2026-12-07","recipient":"ITM București","channel":"online_form"}', files)
  from public.work_accident_cases where id = pg_temp.case_id();
$$;

select pg_temp.act_as('9a100000-0000-4000-8000-000000000002');
select throws_ok(
  $$ select pg_temp.new_case('[{"employee_id":"9a400000-0000-4000-8000-000000000002","consequence":"minor"}]') $$,
  '23503', null, 'a case cannot name an employee of another client');
select is((select count(*) from public.work_accident_cases), 0::bigint, 'a failed victim insert rolls back intake');
select lives_ok(
  $$ select pg_temp.new_case('[{"outside_name":"Andrei Mihăilescu","outside_employer_name":"Imobiliara Nord S.R.L.","outside_cnp":"1000000000000","consequence":"temporary_incapacity","periods":[{"started_on":"2026-12-07"}]}]') $$,
  'a specialist can record a case and the victim’s incapacity');
select is((select count(*) from public.work_accident_incapacity_periods), 1::bigint, 'intake records the period');
with removed as (delete from public.work_accident_cases returning id)
select is((select count(*) from removed), 0::bigint, 'a specialist cannot delete a case');

insert into public.work_accident_evidence_files (id, organization_id, client_id, case_id, original_file_name, explanation, mime_type, sha256, size_bytes)
values ('9a500000-0000-4000-8000-000000000001', '9a200000-0000-4000-8000-000000000001',
  '9a300000-0000-4000-8000-000000000001', pg_temp.case_id(), 'Notă.pdf', 'Locul căderii', 'application/pdf', repeat('a', 64), 8);
select throws_ok($$ select pg_temp.send_communication(array['9a500000-0000-4000-8000-000000000001'::uuid]) $$,
  'WAC04', null, 'a sending cannot include a pending upload');
select is((select count(*) from public.work_accident_sendings), 0::bigint, 'the rejected sending was rolled back');
select lives_ok($$ insert into storage.objects (bucket_id, name) values
  ('client-files', pg_temp.path_of('9a500000-0000-4000-8000-000000000001')) $$,
  'the uploading member can store the object at its case path');
update public.work_accident_evidence_files set ready_at = now() where id = '9a500000-0000-4000-8000-000000000001';
select lives_ok($$ select pg_temp.send_communication(array['9a500000-0000-4000-8000-000000000001'::uuid]) $$,
  'a sending can include the stored file');
select ok((select locked_at is not null from public.work_accident_evidence_files), 'the sending locks the evidence');
select throws_ok($$ update public.work_accident_evidence_files set deleting_at = now() $$,
  'WAC03', null, 'a sent file cannot be marked for deletion');

select pg_temp.act_as('9a100000-0000-4000-8000-000000000003');
select is((select count(*) from public.work_accident_victims), 0::bigint, 'a different organization cannot see victims');
select is((select count(*) from public.work_accident_sendings), 0::bigint, 'a different organization cannot see sendings');
select is((select count(*) from storage.objects where name like '%/work-accidents/%'), 0::bigint,
  'a different organization cannot see storage objects');

select pg_temp.act_as('9a100000-0000-4000-8000-000000000001');
select throws_ok($$ select public.prepare_work_accident_delete('9a300000-0000-4000-8000-000000000001', pg_temp.case_id()) $$,
  'WAC02', null, 'an owner cannot delete after a communication sending');
update public.clients set archived_at = now() where id = '9a300000-0000-4000-8000-000000000001';
select throws_ok($$ update public.work_accident_victims set consequence = 'minor' $$,
  'CLA01', null, 'archiving the client freezes the case and its children');
select is((select count(*) from public.work_accident_evidence_files), 1::bigint, 'the archived evidence is still visible');

update public.clients set archived_at = null where id = '9a300000-0000-4000-8000-000000000001';
select set_config('work_accidents.test_draft', pg_temp.new_case('[{"outside_name":"Andrei Mihăilescu","outside_employer_name":"Imobiliara Nord S.R.L.","consequence":"unknown"}]')::text, true);

insert into public.work_accident_evidence_files (id, organization_id, client_id, case_id, original_file_name, explanation, mime_type, sha256, size_bytes)
values ('9a500000-0000-4000-8000-000000000002', '9a200000-0000-4000-8000-000000000001',
  '9a300000-0000-4000-8000-000000000001', current_setting('work_accidents.test_draft')::uuid,
  'Notă.pdf', 'Rampa', 'application/pdf', repeat('a', 64), 8);
insert into storage.objects (bucket_id, name) values ('client-files', pg_temp.path_of('9a500000-0000-4000-8000-000000000002'));
update public.work_accident_evidence_files set ready_at = now() where id = '9a500000-0000-4000-8000-000000000002';
select lives_ok($$ insert into public.work_accident_evidence_files (id, organization_id, client_id, case_id, replaces_id, original_file_name, explanation, mime_type, sha256, size_bytes)
  values ('9a500000-0000-4000-8000-000000000003', '9a200000-0000-4000-8000-000000000001',
    '9a300000-0000-4000-8000-000000000001', current_setting('work_accidents.test_draft')::uuid,
    '9a500000-0000-4000-8000-000000000002', 'Notă nouă.pdf', 'Rampa', 'application/pdf', repeat('b', 64), 9) $$,
  'replacement adds a version alongside its predecessor');
select is((select count(*) from public.work_accident_evidence_files where case_id = current_setting('work_accidents.test_draft')::uuid), 2::bigint,
  'both versions remain in the case');
select lives_ok($$ select public.prepare_work_accident_delete('9a300000-0000-4000-8000-000000000001', current_setting('work_accidents.test_draft')::uuid) $$,
  'an owner can prepare an uncommunicated case for deletion');
select throws_ok($$ delete from public.work_accident_evidence_files where id = '9a500000-0000-4000-8000-000000000002' $$,
  'WAC04', null, 'the evidence row stays until the stored object has been removed');
-- The test created storage metadata only, so there is no stored object to remove through the API.
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where name = pg_temp.path_of('9a500000-0000-4000-8000-000000000002');
delete from public.work_accident_evidence_files where case_id = current_setting('work_accidents.test_draft')::uuid;
select lives_ok($$ delete from public.work_accident_cases where id = current_setting('work_accidents.test_draft')::uuid $$,
  'the owner can finish deletion after removing evidence');
select is((select count(*) from public.work_accident_cases where id = current_setting('work_accidents.test_draft')::uuid), 0::bigint,
  'the deleted case no longer appears');

select set_config('work_accidents.test_draft', pg_temp.new_case('[]')::text, true);
insert into public.work_accident_steps (organization_id, client_id, case_id, step, completed_at)
values ('9a200000-0000-4000-8000-000000000001', '9a300000-0000-4000-8000-000000000001',
  current_setting('work_accidents.test_draft')::uuid, 'communication', now());
update public.work_accident_steps set completed_at = null where case_id = current_setting('work_accidents.test_draft')::uuid;
select throws_ok($$ delete from public.work_accident_cases where id = current_setting('work_accidents.test_draft')::uuid $$,
  'WAC02', null, 'reopening a completed communication does not undo the deletion guard');

reset role;
select ok((select count(*) > 0 and bool_and(details is null) from audit.events
  where table_name = 'work_accident_victims' and action = 'insert'
  and organization_id = '9a200000-0000-4000-8000-000000000001'),
  'the audit event omits personal facts');

select * from finish();
rollback;
