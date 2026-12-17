begin;
select plan(61);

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
create function pg_temp.case_id() returns uuid language sql stable as $$ select current_setting('work_accidents.test_case')::uuid $$;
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
  $$ select set_config('work_accidents.test_case', pg_temp.new_case('[{"outside_name":"Andrei Mihăilescu","outside_employer_name":"Imobiliara Nord S.R.L.","outside_cnp":"1000000000000","consequence":"temporary_incapacity","periods":[{"started_on":"2026-12-07"}]}]')::text, true) $$,
  'a specialist can record a case and the victim’s incapacity');
select is((select count(*) from public.work_accident_incapacity_periods), 1::bigint, 'intake records the period');
with removed as (delete from public.work_accident_cases returning id)
select is((select count(*) from removed), 0::bigint, 'a specialist cannot delete a case');

select throws_ok($$ select public.prepare_work_accident_delete('9a300000-0000-4000-8000-000000000001', pg_temp.case_id()) $$,
  '42501', null, 'a specialist cannot prepare deletion even when the case is uncommunicated');

insert into public.work_accident_evidence_files (id, organization_id, client_id, case_id, original_file_name, explanation, mime_type, sha256, size_bytes)
values ('9a500000-0000-4000-8000-000000000001', '9a200000-0000-4000-8000-000000000001',
  '9a300000-0000-4000-8000-000000000001', pg_temp.case_id(), 'Notă.pdf', 'Locul căderii', 'application/pdf', repeat('a', 64), 8);
select throws_ok($$ select pg_temp.send_communication(array['9a500000-0000-4000-8000-000000000001'::uuid]) $$,
  'WAC04', null, 'a sending cannot include a pending upload');
select is((select count(*) from public.work_accident_sendings), 0::bigint, 'the rejected sending was rolled back');
select throws_ok($$ insert into storage.objects (bucket_id, name) values
  ('client-files', pg_temp.path_of('9a500000-0000-4000-8000-000000000001')) $$,
  '42501', null, 'the uploader cannot put unverified bytes at the case path');
reset role;
insert into storage.objects (bucket_id, name) values ('client-files', pg_temp.path_of('9a500000-0000-4000-8000-000000000001'));
update public.work_accident_evidence_files set ready_at = now() where id = '9a500000-0000-4000-8000-000000000001';
set local role authenticated;
select lives_ok($$ select pg_temp.send_communication(array['9a500000-0000-4000-8000-000000000001'::uuid]) $$,
  'a sending can include the stored file');
select ok((select locked_at is not null from public.work_accident_evidence_files), 'the sending locks the evidence');
select throws_ok($$ update public.work_accident_evidence_files set deleting_at = now() $$,
  'WAC03', null, 'a sent file cannot be marked for deletion');

select throws_ok($$ select public.delete_work_accident_evidence('9a300000-0000-4000-8000-000000000001',
    pg_temp.case_id(), '9a500000-0000-4000-8000-000000000001') $$,
  'WAC03', null, 'the removal RPC cannot delete evidence included in a sending');
select throws_ok($$ update public.work_accident_evidence_files set locked_at = null $$,
  '42501', null, 'a member cannot write the evidence lock directly');
select set_config('storage.allow_delete_query', 'true', true);
with removed as (
  delete from storage.objects where name = pg_temp.path_of('9a500000-0000-4000-8000-000000000001') returning id
)
select is((select count(*) from removed), 0::bigint, 'Storage refuses to delete a locked object');
select lives_ok($$ update public.work_accident_sendings set registration_number = '17', answer = 'approved', answer_note = 'Avizat' $$,
  'a member can add the registration number and answer after the sending');
select is((select answer from public.work_accident_sendings), 'approved', 'the sending answer is stored');
select throws_ok($$ update public.work_accident_sendings set sent_on = current_date $$,
  '42501', null, 'a member cannot change the date of a sending');
select throws_ok($$ update public.work_accident_sendings set recipient = 'Alt destinatar' $$,
  '42501', null, 'a member cannot change the recipient of a sending');
select throws_ok($$ update public.work_accident_sending_files set evidence_file_id = gen_random_uuid() $$,
  '42501', null, 'a member cannot change a sending evidence link');
select throws_ok($$ insert into public.work_accident_sending_files
    (organization_id, client_id, case_id, sending_id, evidence_file_id)
  select organization_id, client_id, case_id, id, gen_random_uuid() from public.work_accident_sendings $$,
  '42501', null, 'a member cannot append evidence to an existing sending');

select pg_temp.act_as('9a100000-0000-4000-8000-000000000003');
select throws_ok($$
  insert into public.work_accident_sendings (organization_id, client_id, case_id, step, sent_on, recipient, channel)
  values ('9a200000-0000-4000-8000-000000000001', '9a300000-0000-4000-8000-000000000001',
    pg_temp.case_id(), 'communication', current_date, 'ITM București', 'online_form') $$,
  '42501', null, 'a different organization cannot insert a sending into the case');
select throws_ok($$
  select public.add_work_accident_sending('9a300000-0000-4000-8000-000000000001', pg_temp.case_id(),
    null, '{}', array[]::uuid[]) $$,
  'P0002', null, 'the sending RPC does not expose a case in another organization');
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
select throws_ok($$ update public.work_accident_sendings set answer = null $$,
  'CLA01', null, 'the archived client freeze covers sending answers');
select is((select count(*) from public.work_accident_evidence_files), 1::bigint, 'the archived evidence is still visible');

update public.clients set archived_at = null where id = '9a300000-0000-4000-8000-000000000001';
select set_config('work_accidents.test_draft', pg_temp.new_case('[{"outside_name":"Andrei Mihăilescu","outside_employer_name":"Imobiliara Nord S.R.L.","consequence":"unknown"}]')::text, true);

insert into public.work_accident_evidence_files (id, organization_id, client_id, case_id, original_file_name, explanation, mime_type, sha256, size_bytes)
values ('9a500000-0000-4000-8000-000000000002', '9a200000-0000-4000-8000-000000000001',
  '9a300000-0000-4000-8000-000000000001', current_setting('work_accidents.test_draft')::uuid,
  'Notă.pdf', 'Rampa', 'application/pdf', repeat('a', 64), 8);
reset role;
insert into storage.objects (bucket_id, name) values ('client-files', pg_temp.path_of('9a500000-0000-4000-8000-000000000002'));
update public.work_accident_evidence_files set ready_at = now() where id = '9a500000-0000-4000-8000-000000000002';
set local role authenticated;
select lives_ok($$ insert into public.work_accident_evidence_files (id, organization_id, client_id, case_id, replaces_id, original_file_name, explanation, mime_type, sha256, size_bytes)
  values ('9a500000-0000-4000-8000-000000000003', '9a200000-0000-4000-8000-000000000001',
    '9a300000-0000-4000-8000-000000000001', current_setting('work_accidents.test_draft')::uuid,
    '9a500000-0000-4000-8000-000000000002', 'Notă nouă.pdf', 'Rampa', 'application/pdf', repeat('b', 64), 9) $$,
  'replacement adds a version alongside its predecessor');
select is((select count(*) from public.work_accident_evidence_files where case_id = current_setting('work_accidents.test_draft')::uuid), 2::bigint,
  'both versions remain in the case');
select throws_ok($$ select pg_temp.send_communication(array['9a500000-0000-4000-8000-000000000002'::uuid]) $$,
  'WAC04', null, 'a sending cannot include ready evidence from another case');
select lives_ok($$ select public.prepare_work_accident_delete('9a300000-0000-4000-8000-000000000001', current_setting('work_accidents.test_draft')::uuid) $$,
  'an owner can prepare an uncommunicated case for deletion');
select set_config('work_accidents.test_deletion_version',
  (select updated_at::text from public.work_accident_cases where id = current_setting('work_accidents.test_draft')::uuid), true);
select is((select count(*) from public.prepare_work_accident_delete(
    '9a300000-0000-4000-8000-000000000001', current_setting('work_accidents.test_draft')::uuid)), 2::bigint,
  'preparing a case again returns the remaining evidence');
select is((select updated_at::text from public.work_accident_cases where id = current_setting('work_accidents.test_draft')::uuid),
  current_setting('work_accidents.test_deletion_version'), 'retrying prepare does not touch the case');
select throws_ok($$ delete from public.work_accident_evidence_files where id = '9a500000-0000-4000-8000-000000000002' $$,
  '42501', null, 'a member cannot bypass the evidence removal list');
select public.delete_work_accident_evidence(
  '9a300000-0000-4000-8000-000000000001', current_setting('work_accidents.test_draft')::uuid);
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

select set_config('work_accidents.test_edit', pg_temp.new_case('[
  {"outside_name":"Andrei Mihăilescu","outside_employer_name":"Imobiliara Nord S.R.L.","consequence":"temporary_incapacity","periods":[{"started_on":"2026-12-07"}]},
  {"outside_name":"Ana Dumitrescu","outside_employer_name":"Imobiliara Nord S.R.L.","consequence":"unknown"}
]')::text, true);
create function pg_temp.edit_case() returns uuid language sql stable as $$
  select current_setting('work_accidents.test_edit')::uuid;
$$;
create function pg_temp.save_edit(victims jsonb, expected timestamptz)
returns uuid language sql as $$
  select public.save_work_accident('9a300000-0000-4000-8000-000000000001', pg_temp.edit_case(), '{}', victims, expected);
$$;
create function pg_temp.edit_version() returns timestamptz language sql stable as $$
  select updated_at from public.work_accident_cases where id = pg_temp.edit_case();
$$;
create function pg_temp.kept_victim() returns uuid language sql stable as $$
  select current_setting('work_accidents.test_kept_victim')::uuid;
$$;
select set_config('work_accidents.test_kept_victim', id::text, true)
from public.work_accident_victims where case_id = pg_temp.edit_case() and outside_name = 'Andrei Mihăilescu';
insert into public.work_accident_steps (organization_id, client_id, case_id, step, victim_id)
select organization_id, client_id, case_id, 'fiam', id
from public.work_accident_victims where case_id = pg_temp.edit_case() and id <> pg_temp.kept_victim();

select throws_ok($$ select pg_temp.save_edit('[]', '2000-01-01') $$, 'WAC05', null, 'a stale case edit is refused');
select is(pg_temp.save_edit(jsonb_build_array(jsonb_build_object(
    'id', pg_temp.kept_victim(), 'outside_name', 'Andrei Mihăilescu', 'outside_employer_name', 'Imobiliara Nord S.R.L.',
    'consequence', 'temporary_incapacity', 'periods',
    '[{"started_on":"2026-12-08","ended_on":"2026-12-11","outcome":"return_to_work"}]'::jsonb
  )), pg_temp.edit_version()), pg_temp.edit_case(), 'editing preserves the case ID');
select is((select array_agg(id) from public.work_accident_victims where case_id = pg_temp.edit_case()),
  array[pg_temp.kept_victim()], 'the edit keeps the supplied victim ID and removes the omitted victim');
select is((select count(*) from public.work_accident_steps where case_id = pg_temp.edit_case()), 0::bigint,
  'omitting a victim removes their FIAM step');
select results_eq($$ select victim_id, started_on, ended_on from public.work_accident_incapacity_periods
    where case_id = pg_temp.edit_case() $$,
  $$ values (pg_temp.kept_victim(), date '2026-12-08', date '2026-12-11') $$, 'editing replaces the old period');

select public.save_work_accident_step('9a300000-0000-4000-8000-000000000001', pg_temp.edit_case(),
  pg_temp.edit_version(), 'investigation', null, null, 'Primul termen', null);
select public.save_work_accident_step('9a300000-0000-4000-8000-000000000001', pg_temp.edit_case(),
  pg_temp.edit_version(), 'investigation', null, now(), 'Termen actualizat', null);
select results_eq($$ select note, completed_at is not null from public.work_accident_steps
    where case_id = pg_temp.edit_case() and step = 'investigation' $$,
  $$ values ('Termen actualizat'::text, true) $$, 'a null victim matches the original case-wide step on conflict');

insert into public.work_accident_statements (organization_id, client_id, case_id, outside_name, outside_employer_name, victim_id, role, state)
select organization_id, client_id, case_id, outside_name, outside_employer_name, id, 'victim', 'on_paper'
from public.work_accident_victims where id = pg_temp.kept_victim();
select throws_ok($$ select pg_temp.save_edit('[]', pg_temp.edit_version()) $$,
  'WAC06', 'work_accident_victim_in_use', 'an omitted victim with a statement is refused before deletion');

insert into public.work_accident_sendings (organization_id, client_id, case_id, step, victim_id, sent_on, recipient, channel)
select organization_id, client_id, case_id, 'fiam', id, current_date, 'ITM București', 'online_form'
from public.work_accident_victims where case_id = pg_temp.case_id();
select throws_ok($$
  select public.save_work_accident(client_id, id, '{}', '[]', updated_at)
  from public.work_accident_cases where id = pg_temp.case_id() $$,
  'WAC06', 'work_accident_victim_in_use', 'an omitted victim with a sending is refused before deletion');

insert into public.work_accident_evidence_files
  (id, organization_id, client_id, case_id, original_file_name, explanation, mime_type, sha256, size_bytes)
select '9a500000-0000-4000-8000-000000000004', organization_id, client_id, id,
  'Notă.pdf', 'Rampa', 'application/pdf', repeat('a', 64), 8
from public.work_accident_cases where id = pg_temp.edit_case();
update public.work_accident_cases set ending = 'not_work_accident', closed_at = now() where id = pg_temp.edit_case();
select throws_ok($$ select pg_temp.save_edit(null, pg_temp.edit_version()) $$,
  'WAC01', null, 'a closed case cannot be edited');
select lives_ok($$
  select public.delete_work_accident_evidence('9a300000-0000-4000-8000-000000000001',
    pg_temp.edit_case(), '9a500000-0000-4000-8000-000000000004'); $$,
  'a stranded pending upload can be discarded after closing');
select lives_ok($$
  update public.work_accident_cases set ending = 'none', closed_at = null where id = pg_temp.edit_case() $$,
  'a closed case can reopen');
reset role;
select set_config('request.jwt.claims', '', true);
update public.work_accident_cases set start = 'medical_certificate' where id = pg_temp.case_id();

select pg_temp.act_as('9a100000-0000-4000-8000-000000000001');
select throws_ok($$
  update public.work_accident_cases set ending = 'declaration_archived', closed_at = now() where id = pg_temp.case_id() $$,
  'WAC02', null, 'a communicated medical-certificate case cannot end as a declaration archived');
update public.work_accident_cases set ending = 'registered', closed_at = now() where id = pg_temp.case_id();
select throws_ok($$ update public.work_accident_sendings set answer = 'returned' where case_id = pg_temp.case_id() $$,
  'WAC01', null, 'a closed case freezes an existing sending answer');

reset role;
select ok((select count(*) > 0 and bool_and(details is null) from audit.events
  where table_name = 'work_accident_victims' and action = 'insert'
  and organization_id = '9a200000-0000-4000-8000-000000000001'),
  'the audit event omits personal facts');

select pg_temp.act_as('9a100000-0000-4000-8000-000000000001');
select set_config('work_accidents.fiam_case', pg_temp.new_case(
  '[{"outside_name":"Ioana Pătrașcu","outside_employer_name":"Imobiliara Nord S.R.L.","consequence":"temporary_incapacity"}]'
)::text, true);
create function pg_temp.save_fiam(expected timestamptz, case_answers jsonb, answers jsonb)
returns void language sql as $$
  select public.save_work_accident_fiam(c.client_id, c.id, v.id,
    coalesce(expected, c.updated_at), case_answers, answers)
  from public.work_accident_cases c join public.work_accident_victims v on v.case_id = c.id
  where c.id = current_setting('work_accidents.fiam_case')::uuid;
$$;
select set_config('work_accidents.fiam_version',
  (select updated_at::text from public.work_accident_cases
   where id = current_setting('work_accidents.fiam_case')::uuid), true);
select lives_ok(
  $$ select pg_temp.save_fiam(null, '{"registerSequence":14}', '{"fiamNumber":"247"}') $$,
  'FIAM saves shared facts and a victim’s answers under one version');
select throws_ok(
  $$ select pg_temp.save_fiam(current_setting('work_accidents.fiam_version')::timestamptz, null, '{}') $$,
  'WAC05', null, 'the version before saving the annex number is stale');
select is(
  (select fiam_answers from public.work_accident_victims where case_id = current_setting('work_accidents.fiam_case')::uuid),
  '{"fiamNumber":"247"}'::jsonb, 'the stale save leaves the FIAM number on the victim');
select is(
  (select fiam_answers from public.work_accident_cases where id = current_setting('work_accidents.fiam_case')::uuid),
  '{"registerSequence":14}'::jsonb, 'the register sequence stays on the case');
select throws_ok(
  $$ select pg_temp.save_fiam(null, jsonb_build_object('itmReportNumber', repeat('a', 4096)), null) $$,
  '23514', null, 'case FIAM answers have a size limit');
select throws_ok(
  $$ select pg_temp.save_fiam(null, null, jsonb_build_object('outsideDomicile', repeat('a', 16384))) $$,
  '23514', null, 'victim FIAM answers have a size limit');
update public.work_accident_cases set ending = 'registered', closed_at = now()
where id = current_setting('work_accidents.fiam_case')::uuid;
select throws_ok(
  $$ select pg_temp.save_fiam(null, '{}', null) $$,
  'WAC01', null, 'a closed case refuses FIAM changes');

select * from finish();
rollback;
