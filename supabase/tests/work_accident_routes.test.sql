begin;
select plan(44);

insert into auth.users (id, email, raw_app_meta_data) values
  ('9b100000-0000-4000-8000-000000000001', 'routes-owner@example.test', '{"provider":"email"}'),
  ('9b100000-0000-4000-8000-000000000002', 'routes-specialist@example.test', '{"provider":"email"}');
insert into public.organizations (id, name) values ('9b200000-0000-4000-8000-000000000001', 'Rapid Livrări');
insert into public.organization_members (user_id, organization_id, role) values
  ('9b100000-0000-4000-8000-000000000001', '9b200000-0000-4000-8000-000000000001', 'owner'),
  ('9b100000-0000-4000-8000-000000000002', '9b200000-0000-4000-8000-000000000001', 'specialist');
insert into public.clients (id, organization_id, legal_name, cui, stage) values
  ('9b300000-0000-4000-8000-000000000001', '9b200000-0000-4000-8000-000000000001', 'Rapid Livrări S.R.L.', '1590082', 'client');

create function pg_temp.act_as(user_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'app_metadata', '{"provider":"email"}'::jsonb)::text, true);
$$;
create function pg_temp.new_case(start text, route text, victims jsonb) returns uuid language sql as $$
  select public.save_work_accident('9b300000-0000-4000-8000-000000000001', null,
    jsonb_build_object('kind', 'accident', 'occurred_at', '2026-12-07T10:00:00+02:00',
      'outside_company_name', 'Rapid Livrări S.R.L.', 'outside_address', 'Strada Atelierului 10',
      'description', 'S-a produs o cădere.', 'suggested_route', route, 'start', start),
    victims, null);
$$;
create function pg_temp.the(name text) returns uuid language sql stable as $$
  select current_setting('routes.' || name)::uuid;
$$;
create function pg_temp.remember(name text, value uuid) returns void language sql as $$
  select set_config('routes.' || name, value::text, true);
$$;
create function pg_temp.add_file(file_id uuid, case_id uuid, purpose text, replaces uuid default null,
  report_number text default null, report_received_on date default null)
returns void language plpgsql as $$
begin
  insert into public.work_accident_evidence_files (id, organization_id, client_id, case_id, replaces_id,
    original_file_name, explanation, mime_type, sha256, size_bytes, purpose, report_number, report_received_on)
  values (file_id, '9b200000-0000-4000-8000-000000000001', '9b300000-0000-4000-8000-000000000001', case_id, replaces,
    'Act.pdf', 'Act', 'application/pdf', repeat('a', 64), 8, purpose, report_number, report_received_on);
end;
$$;
create function pg_temp.ready(file_id uuid) returns void language sql security definer as $$
  insert into storage.objects (bucket_id, name)
  select 'client-files', storage_path from public.work_accident_evidence_files where id = file_id;
  update public.work_accident_evidence_files set ready_at = clock_timestamp() where id = file_id;
$$;
create function pg_temp.completed_steps(case_id uuid) returns text[] language sql stable as $$
  select coalesce(array_agg(s.step || coalesce(':' || v.outside_name, '') order by s.step::text, v.outside_name), '{}')
  from public.work_accident_steps s left join public.work_accident_victims v on v.id = s.victim_id
  where s.case_id = $1 and s.completed_at is not null;
$$;
create function pg_temp.victim(case_id uuid, name text) returns uuid language sql stable as $$
  select id from public.work_accident_victims where case_id = $1 and outside_name = name;
$$;

select pg_temp.act_as('9b100000-0000-4000-8000-000000000002');
select pg_temp.remember('declaration', pg_temp.new_case('medical_certificate', 'commission',
  '[{"outside_name":"Andrei Mihăilescu","outside_employer_name":"Imobiliara Nord S.R.L.","consequence":"unknown"}]'));
select throws_ok($$
  update public.work_accident_cases set ending = 'declaration_archived', closed_at = now() where id = pg_temp.the('declaration') $$,
  'WAC04', null, 'the archive is refused without a certificate or a declaration');
select pg_temp.add_file('9b500000-0000-4000-8000-000000000001', pg_temp.the('declaration'), 'medical_certificate');
select pg_temp.ready('9b500000-0000-4000-8000-000000000001');
select throws_ok($$
  update public.work_accident_cases set ending = 'declaration_archived', closed_at = now() where id = pg_temp.the('declaration') $$,
  'WAC04', null, 'the archive is refused with a certificate but no declaration');
insert into public.work_accident_statements (id, organization_id, client_id, case_id, outside_name, outside_employer_name, role, state)
values ('9b600000-0000-4000-8000-000000000001', '9b200000-0000-4000-8000-000000000001', '9b300000-0000-4000-8000-000000000001',
  pg_temp.the('declaration'), 'Andrei Mihăilescu', 'Imobiliara Nord S.R.L.', 'medical_declaration', 'on_paper');
select throws_ok($$
  update public.work_accident_cases set ending = 'declaration_archived', closed_at = now() where id = pg_temp.the('declaration') $$,
  'WAC04', null, 'a paper declaration that has not come back does not count');
reset role;
insert into storage.objects (bucket_id, name, metadata)
select 'work-accident-statements', storage_prefix || '/paper-original-0123456789abcdef0123456789abcdef',
  '{"size":8,"mimetype":"application/pdf"}'::jsonb from public.work_accident_statements where id = '9b600000-0000-4000-8000-000000000001';
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true),
  set_config('request.headers', json_build_object('x-audit-actor', '9b100000-0000-4000-8000-000000000002')::text, true);
select public.publish_statement_paper_original(s.organization_id, s.client_id, s.case_id, s.id,
  '9b100000-0000-4000-8000-000000000002', o.id, o.name, repeat('a',64), 8, 'application/pdf')
from public.work_accident_statements s join storage.objects o
  on o.name = s.storage_prefix || '/paper-original-0123456789abcdef0123456789abcdef'
where s.id = '9b600000-0000-4000-8000-000000000001';
reset role;
select pg_temp.act_as('9b100000-0000-4000-8000-000000000002');
select ok((select paper_received_at between now() and clock_timestamp() from public.work_accident_statements
    where id = '9b600000-0000-4000-8000-000000000001'),
  'a member reads the date the paper declaration came back');
select public.delete_work_accident_evidence('9b300000-0000-4000-8000-000000000001', pg_temp.the('declaration'),
  '9b500000-0000-4000-8000-000000000001');
select throws_ok($$
  update public.work_accident_cases set ending = 'declaration_archived', closed_at = now() where id = pg_temp.the('declaration') $$,
  'WAC04', null, 'a deleted certificate does not count');
select pg_temp.add_file('9b500000-0000-4000-8000-000000000002', pg_temp.the('declaration'), 'medical_certificate');
select pg_temp.ready('9b500000-0000-4000-8000-000000000002');
select lives_ok($$
  update public.work_accident_cases set ending = 'declaration_archived', closed_at = now() where id = pg_temp.the('declaration') $$,
  'the archive is accepted with the certificate and the received declaration');

select pg_temp.act_as('9b100000-0000-4000-8000-000000000001');
with removed as (delete from public.work_accident_cases where id = pg_temp.the('declaration') returning id)
select is((select count(*) from removed), 0::bigint, 'an owner cannot delete an archived declaration');
select throws_ok($$ select public.prepare_work_accident_delete('9b300000-0000-4000-8000-000000000001', pg_temp.the('declaration')) $$,
  'WAC01', null, 'an owner cannot start deleting an archived declaration');
reset role;
select set_config('request.jwt.claims', '', true);
select throws_ok($$ delete from public.work_accident_cases where id = pg_temp.the('declaration') $$,
  'WAC01', null, 'an archived declaration is kept even past row security');
select pg_temp.act_as('9b100000-0000-4000-8000-000000000001');
update public.work_accident_cases set ending = 'none', closed_at = null where id = pg_temp.the('declaration');
select lives_ok($$ select public.prepare_work_accident_delete('9b300000-0000-4000-8000-000000000001', pg_temp.the('declaration')) $$,
  'a reopened declaration can be deleted again by an owner');

select pg_temp.remember('itm', pg_temp.new_case('event', 'itm', '[
  {"outside_name":"Andrei Mihăilescu","outside_employer_name":"Imobiliara Nord S.R.L.","consequence":"temporary_incapacity","periods":[{"started_on":"2026-12-07"}]},
  {"outside_name":"Ana Dumitrescu","outside_employer_name":"Imobiliara Nord S.R.L.","consequence":"unknown"},
  {"outside_name":"Ion Popa","outside_employer_name":"Imobiliara Nord S.R.L.","consequence":"minor"},
  {"outside_name":"Mihai Ionescu","outside_employer_name":"Imobiliara Nord S.R.L.","consequence":"obvious_invalidity"}
]'));
select throws_ok($$ select pg_temp.add_file(gen_random_uuid(), pg_temp.the('itm'), 'itm_report') $$,
  '23514', null, 'an ITM report needs its number and receipt date');
select throws_ok($$ select pg_temp.add_file(gen_random_uuid(), pg_temp.the('itm'), 'itm_report', null, '12', null) $$,
  '23514', null, 'an ITM report needs its receipt date');
select throws_ok($$ select pg_temp.add_file(gen_random_uuid(), pg_temp.the('itm'), 'minor_report', null, '12', '2026-12-08') $$,
  '23514', null, 'another purpose carries no report metadata');
select throws_ok($$ select pg_temp.add_file(gen_random_uuid(), pg_temp.the('itm'), 'itm_report', null, '  ', '2026-12-08') $$,
  '23514', null, 'a blank report number is refused');
select throws_ok($$ select pg_temp.add_file(gen_random_uuid(), pg_temp.the('itm'), 'photo') $$,
  '23514', null, 'an unknown purpose is refused');

select pg_temp.add_file('9b500000-0000-4000-8000-000000000011', pg_temp.the('itm'), 'itm_report', null, '101', '2026-12-08');
select is((select itm_report_received_on from public.work_accident_cases where id = pg_temp.the('itm')), null::date,
  'an unfinished upload does not set the report date');
select pg_temp.ready('9b500000-0000-4000-8000-000000000011');
select is((select itm_report_received_on from public.work_accident_cases where id = pg_temp.the('itm')), '2026-12-08'::date,
  'the report date follows the report once it is stored');
select pg_temp.add_file('9b500000-0000-4000-8000-000000000012', pg_temp.the('itm'), 'itm_report',
  '9b500000-0000-4000-8000-000000000011', '101/A', '2026-12-09');
select pg_temp.ready('9b500000-0000-4000-8000-000000000012');
select is((select itm_report_received_on from public.work_accident_cases where id = pg_temp.the('itm')), '2026-12-09'::date,
  'a new version replaces the report date');
select public.delete_work_accident_evidence('9b300000-0000-4000-8000-000000000001', pg_temp.the('itm'),
  '9b500000-0000-4000-8000-000000000012');
select is((select itm_report_received_on from public.work_accident_cases where id = pg_temp.the('itm')), '2026-12-08'::date,
  'deleting the new version restores the earlier report date');

select throws_ok($$ update public.work_accident_cases set itm_followup_at = now() where id = pg_temp.the('itm') $$,
  '42501', null, 'a member cannot set the follow-up directly');
select throws_ok($$ update public.work_accident_cases set last_closed_at = now() where id = pg_temp.the('itm') $$,
  '42501', null, 'a member cannot set the last closing directly');

insert into public.work_accident_steps (organization_id, client_id, case_id, step, victim_id, completed_at)
select '9b200000-0000-4000-8000-000000000001', '9b300000-0000-4000-8000-000000000001', pg_temp.the('itm'), step::public.work_accident_step_key, victim, now()
from (values ('investigation', null::uuid), ('inspector_documents', null), ('itm_report', null), ('registers', null),
  ('fiam', pg_temp.victim(pg_temp.the('itm'), 'Andrei Mihăilescu')),
  ('fiam_annex', pg_temp.victim(pg_temp.the('itm'), 'Andrei Mihăilescu')),
  ('fiam', pg_temp.victim(pg_temp.the('itm'), 'Ana Dumitrescu'))) as s(step, victim);
select set_config('routes.all_done', array_to_string(pg_temp.completed_steps(pg_temp.the('itm')), ','), true);

update public.work_accident_victims set consequence = 'death' where id = pg_temp.victim(pg_temp.the('itm'), 'Andrei Mihăilescu');
select is((select itm_followup_at from public.work_accident_cases where id = pg_temp.the('itm')), null,
  'a death while the case is still open needs no follow-up');
select is(array_to_string(pg_temp.completed_steps(pg_temp.the('itm')), ','), current_setting('routes.all_done'),
  'a death while the case is still open keeps every step');
update public.work_accident_victims set consequence = 'temporary_incapacity' where id = pg_temp.victim(pg_temp.the('itm'), 'Andrei Mihăilescu');
update public.work_accident_victims set fiam_answers = '{"injuryType":"021"}' where id = pg_temp.victim(pg_temp.the('itm'), 'Andrei Mihăilescu');

update public.work_accident_cases set ending = 'registered', closed_at = now() where id = pg_temp.the('itm');
update public.work_accident_cases set ending = 'none', closed_at = null where id = pg_temp.the('itm');
select ok((select last_closed_at is not null from public.work_accident_cases where id = pg_temp.the('itm')),
  'reopening remembers when the case was closed');

update public.work_accident_victims set consequence = 'death' where id = pg_temp.victim(pg_temp.the('itm'), 'Ana Dumitrescu');
update public.work_accident_victims set consequence = 'confirmed_invalidity' where id = pg_temp.victim(pg_temp.the('itm'), 'Ion Popa');
select is((select itm_followup_at from public.work_accident_cases where id = pg_temp.the('itm')), null,
  'a death or invalidity after an unknown or minor consequence needs no follow-up');
select is(array_to_string(pg_temp.completed_steps(pg_temp.the('itm')), ','), current_setting('routes.all_done'),
  'a death or invalidity after an unknown or minor consequence keeps every step');

update public.work_accident_victims set consequence = 'death' where id = pg_temp.victim(pg_temp.the('itm'), 'Andrei Mihăilescu');
select ok((select itm_followup_at is not null and itm_report_received_on is null from public.work_accident_cases where id = pg_temp.the('itm')),
  'a death after incapacity on a reopened case starts the follow-up and clears the report date');
select is(pg_temp.completed_steps(pg_temp.the('itm')), array['fiam:Ana Dumitrescu', 'investigation'],
  'the follow-up reopens the victim''s FIAM steps, the inspector''s documents, the ITM report and the registers');
select results_eq($$
  select victim_id, previous_consequence::text, previous_fiam_answers, previous_periods
  from public.work_accident_register_followups where case_id = pg_temp.the('itm') $$, $$
  select pg_temp.victim(pg_temp.the('itm'), 'Andrei Mihăilescu'), 'temporary_incapacity'::text,
    '{"injuryType":"021"}'::jsonb, '[{"started_on":"2026-12-07","ended_on":null,"outcome":null}]'::jsonb $$,
  'the follow-up preserves only the affected victim''s previous consequence, FIAM and periods');
select throws_ok($$ delete from public.work_accident_register_followups where case_id = pg_temp.the('itm') $$,
  '42501', null, 'a member cannot erase register follow-up history');
select pg_temp.act_as('9b100000-0000-4000-8000-000000000099');
select is((select count(*) from public.work_accident_register_followups), 0::bigint,
  'a person outside the organization cannot read register follow-up history');

reset role;
select set_config('request.jwt.claims', '', true);
select pg_temp.add_file('9b500000-0000-4000-8000-000000000013', pg_temp.the('itm'), 'itm_report', null, '202', '2026-12-10');
update public.work_accident_evidence_files set created_at = clock_timestamp() where id = '9b500000-0000-4000-8000-000000000013';
select pg_temp.act_as('9b100000-0000-4000-8000-000000000002');
select pg_temp.ready('9b500000-0000-4000-8000-000000000013');
select is((select itm_report_received_on from public.work_accident_cases where id = pg_temp.the('itm')), '2026-12-10'::date,
  'the new report after the follow-up sets the report date');
select public.delete_work_accident_evidence('9b300000-0000-4000-8000-000000000001', pg_temp.the('itm'),
  '9b500000-0000-4000-8000-000000000013');
select is((select itm_report_received_on from public.work_accident_cases where id = pg_temp.the('itm')), null::date,
  'a report from before the follow-up does not set the report date');

insert into public.work_accident_victims (organization_id, client_id, case_id, outside_name, outside_employer_name, consequence)
values ('9b200000-0000-4000-8000-000000000001', '9b300000-0000-4000-8000-000000000001', pg_temp.the('itm'),
  'Elena Stan', 'Imobiliara Nord S.R.L.', 'temporary_incapacity');
update public.work_accident_steps set completed_at = now() where case_id = pg_temp.the('itm') and step = 'registers';
select set_config('routes.followup', (select itm_followup_at::text from public.work_accident_cases where id = pg_temp.the('itm')), true);
reset role;
select set_config('request.jwt.claims', '', true);
update public.work_accident_victims set created_at = clock_timestamp() where id = pg_temp.victim(pg_temp.the('itm'), 'Elena Stan');
select pg_temp.act_as('9b100000-0000-4000-8000-000000000002');
update public.work_accident_victims set consequence = 'death' where id = pg_temp.victim(pg_temp.the('itm'), 'Elena Stan');
select is((select itm_followup_at::text from public.work_accident_cases where id = pg_temp.the('itm')), current_setting('routes.followup'),
  'a victim added after the case was closed starts no follow-up');
select ok('registers' = any (pg_temp.completed_steps(pg_temp.the('itm'))),
  'a victim added after the case was closed keeps the registers done');

update public.work_accident_victims set consequence = 'confirmed_invalidity' where id = pg_temp.victim(pg_temp.the('itm'), 'Mihai Ionescu');
select ok((select itm_followup_at::text from public.work_accident_cases where id = pg_temp.the('itm')) <> current_setting('routes.followup'),
  'an obvious invalidity confirmed on a reopened case starts the follow-up again');
select ok(not 'registers' = any (pg_temp.completed_steps(pg_temp.the('itm'))),
  'the confirmed invalidity reopens the registers');

select pg_temp.remember('minor', pg_temp.new_case('event', 'minor',
  '[{"outside_name":"Ion Popa","outside_employer_name":"Rapid Livrări S.R.L.","consequence":"minor"}]'));
select is((select minor_statements_taken from public.work_accident_cases where id = pg_temp.the('minor')), false,
  'a new minor case starts with statements unticked');
insert into public.work_accident_statements (id, organization_id, client_id, case_id, outside_name, outside_employer_name, role, state)
values ('9b600000-0000-4000-8000-000000000010', '9b200000-0000-4000-8000-000000000001', '9b300000-0000-4000-8000-000000000001',
  pg_temp.the('minor'), 'Ioana Pătrașcu', 'Rapid Livrări S.R.L.', 'witness', 'on_paper');
select is((select minor_statements_taken from public.work_accident_cases where id = pg_temp.the('minor')), true,
  'a statement on a minor case ticks minor_statements_taken in the same write');
select throws_ok($$
  update public.work_accident_cases set minor_statements_taken = false where id = pg_temp.the('minor') $$,
  'WAC09', null, 'unticking minor_statements_taken is refused while a live statement exists');
update public.work_accident_statements set state = 'voided', voided_at = now(), voided_by = '9b100000-0000-4000-8000-000000000002',
  void_reason = 'Nu mai e nevoie' where id = '9b600000-0000-4000-8000-000000000010';
select lives_ok($$
  update public.work_accident_cases set minor_statements_taken = false where id = pg_temp.the('minor') $$,
  'unticking minor_statements_taken succeeds once statements are voided');
select pg_temp.remember('minor_cert', pg_temp.new_case('medical_certificate', 'minor',
  '[{"outside_name":"Ion Popa","outside_employer_name":"Rapid Livrări S.R.L.","consequence":"minor"}]'));
insert into public.work_accident_statements (id, organization_id, client_id, case_id, outside_name, outside_employer_name, role, state)
values ('9b600000-0000-4000-8000-000000000011', '9b200000-0000-4000-8000-000000000001', '9b300000-0000-4000-8000-000000000001',
  pg_temp.the('minor_cert'), 'Ion Popa', 'Rapid Livrări S.R.L.', 'medical_declaration', 'on_paper');
select is((select minor_statements_taken from public.work_accident_cases where id = pg_temp.the('minor_cert')), false,
  'an art. 134 declaration does not tick minor_statements_taken');
select lives_ok($$
  update public.work_accident_cases set minor_statements_taken = true where id = pg_temp.the('minor_cert');
  update public.work_accident_cases set minor_statements_taken = false where id = pg_temp.the('minor_cert') $$,
  'an art. 134 declaration does not block unticking minor_statements_taken');

select pg_temp.remember('turned_minor', pg_temp.new_case('event', 'commission',
  '[{"outside_name":"Ion Popa","outside_employer_name":"Rapid Livrări S.R.L.","consequence":"unknown"}]'));
insert into public.work_accident_statements (id, organization_id, client_id, case_id, outside_name, outside_employer_name, role, state)
values ('9b600000-0000-4000-8000-000000000012', '9b200000-0000-4000-8000-000000000001', '9b300000-0000-4000-8000-000000000001',
  pg_temp.the('turned_minor'), 'Ioana Pătrașcu', 'Rapid Livrări S.R.L.', 'witness', 'on_paper');
update public.work_accident_cases set suggested_route = 'minor' where id = pg_temp.the('turned_minor');
select is((select minor_statements_taken from public.work_accident_cases where id = pg_temp.the('turned_minor')), true,
  'a case with a live statement that turns minor ticks minor_statements_taken');

select * from finish();
rollback;
