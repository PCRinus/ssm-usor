begin;
select plan(43);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner-a@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'specialist-b@test', 'x', now(), '{"provider":"email"}', '{}', now(), now());

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Org A'),
  ('22222222-0000-4000-8000-000000000002', 'Org B');

insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner'),
  ('bbbbbbbb-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000002', 'specialist');

insert into public.clients (id, organization_id, legal_name, cui, stage) values
  ('c1c1c1c1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Client of A', '1590082', 'client'),
  ('c1c1c1c1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'Archived of A', '22', 'client'),
  ('c2c2c2c2-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'Client of B', '5022670', 'client');

insert into public.client_workplaces (id, organization_id, client_id, name, sanitary_facilities, room_size_varies) values
  ('a0a0a0a0-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Atelier', '{toilet,washbasin}', true);

insert into public.job_positions (id, organization_id, client_id, name) values
  ('f1f1f1f1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Sudor'),
  ('f1f1f1f1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Contabil'),
  ('f1f1f1f1-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Croitor'),
  ('f1f1f1f1-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000002', 'Șofer'),
  ('f1f1f1f1-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000002', 'Paznic'),
  ('f2f2f2f2-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'c2c2c2c2-0000-4000-8000-000000000001', 'Zidar');

insert into public.job_position_risk_sheets (job_position_id, organization_id, client_id, answers) values
  ('f1f1f1f1-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000002', '{"shifts": 1}'),
  ('f2f2f2f2-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'c2c2c2c2-0000-4000-8000-000000000001', '{"shifts": 2}');

insert into public.job_position_risk_sheets (job_position_id, organization_id, client_id, answers, updated_at) values
  ('f1f1f1f1-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', '{"shifts": 1}', '2026-01-01');

update public.clients set archived_at = now() where id = 'c1c1c1c1-0000-4000-8000-000000000002';

insert into public.imports (id, organization_id, kind, client_id, into_existing_client, created_by, company_cui) values
  ('10000000-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'client', 'c1c1c1c1-0000-4000-8000-000000000001', true, 'aaaaaaaa-0000-4000-8000-000000000001', '1590082');
update public.imports set status = 'ready', started_at = now(), ready_at = now(), proposal = '{"client": {}}'
where id = '10000000-0000-4000-8000-000000000001';

create or replace function pg_temp.act_as(user_id text)
returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'app_metadata', '{"provider":"email"}'::jsonb)::text, true);
$$;

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select lives_ok(
  $$ insert into public.job_position_risk_sheets (job_position_id, organization_id, client_id, answers)
     values ('f1f1f1f1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', '{"teamWork": true}') $$,
  'a member answers the sheet of a post'
);

select throws_ok(
  $$ insert into public.job_position_risk_sheets (job_position_id, organization_id, client_id, answers)
     values ('f1f1f1f1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', '{}') $$,
  '23505', null,
  'a post has one sheet, so a second first save is told apart'
);

select throws_ok(
  $$ insert into public.job_position_risk_sheets (job_position_id, organization_id, client_id, answers)
     values ('f1f1f1f1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', '[]') $$,
  '23514', null,
  'the answers are an object'
);

select throws_ok(
  $$ insert into public.job_position_risk_sheets (job_position_id, organization_id, client_id, answers)
     values ('f1f1f1f1-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', '{}') $$,
  '23503', null,
  'the post is one of the client''s'
);

select throws_ok(
  $$ insert into public.job_position_risk_sheets (job_position_id, organization_id, client_id, answers)
     values ('f2f2f2f2-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'c2c2c2c2-0000-4000-8000-000000000001', '{}') $$,
  '42501', null,
  'a member cannot answer for another organization'
);

select throws_ok(
  $$ insert into public.job_position_risk_sheets (job_position_id, organization_id, client_id, answers)
     values ('f1f1f1f1-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000002', '{}') $$,
  'CLA01', null,
  'nor for an archived client'
);

select throws_ok(
  $$ update public.job_position_risk_sheets set answers = '{}' where job_position_id = 'f1f1f1f1-0000-4000-8000-000000000003' $$,
  'CLA01', null,
  'whose answers stay as they were'
);

select set_eq(
  $$ select job_position_id::text from public.job_position_risk_sheets $$,
  $$ values ('f1f1f1f1-0000-4000-8000-000000000001'), ('f1f1f1f1-0000-4000-8000-000000000003'), ('f1f1f1f1-0000-4000-8000-000000000005') $$,
  'a member reads the sheets of their organization only'
);

select is_empty(
  $$ update public.job_position_risk_sheets set answers = '{}'
     where job_position_id = 'f2f2f2f2-0000-4000-8000-000000000001' returning 1 $$,
  'and changes none of another''s'
);

select throws_ok(
  $$ update public.job_position_risk_sheets set job_position_id = 'f1f1f1f1-0000-4000-8000-000000000002'
     where job_position_id = 'f1f1f1f1-0000-4000-8000-000000000001' $$,
  '42501', null,
  'a sheet does not move to another post'
);

select throws_ok(
  $$ update public.job_position_risk_sheets set updated_at = now() $$,
  '42501', null,
  'nobody writes the version a save compares'
);

select throws_ok(
  $$ insert into public.job_position_risk_sheets (job_position_id, organization_id, client_id, answers, updated_at)
     values ('f1f1f1f1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', '{}', '2020-01-01') $$,
  '42501', null,
  'not even on the first save'
);

select is_empty(
  $$ delete from public.job_position_risk_sheets returning 1 $$,
  'nor deletes a sheet on its own'
);

select public.dismiss_risk_sheet_suggestion('f1f1f1f1-0000-4000-8000-000000000005', id)
from unnest(array['aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb', 'aaaaaaaaaaaaaaaa']) as id;

select results_eq(
  $$ select answers, dismissed_suggestions, updated_at from public.job_position_risk_sheets
     where job_position_id = 'f1f1f1f1-0000-4000-8000-000000000005' $$,
  $$ values ('{"shifts": 1}'::jsonb, '{aaaaaaaaaaaaaaaa,bbbbbbbbbbbbbbbb}'::text[], '2026-01-01'::timestamptz) $$,
  'dismissed suggestions are each kept once, and leave the answers and when they changed'
);

select public.restore_risk_sheet_suggestion('f1f1f1f1-0000-4000-8000-000000000005', 'aaaaaaaaaaaaaaaa');

select results_eq(
  $$ select dismissed_suggestions, updated_at from public.job_position_risk_sheets
     where job_position_id = 'f1f1f1f1-0000-4000-8000-000000000005' $$,
  $$ values ('{bbbbbbbbbbbbbbbb}'::text[], '2026-01-01'::timestamptz) $$,
  'a restored one leaves the others'
);

select throws_ok(
  format($$ select public.dismiss_risk_sheet_suggestion('f1f1f1f1-0000-4000-8000-000000000005', %L) $$, id),
  '23514', null,
  'a dismissed suggestion is an id of 16 hex digits, never ' || quote_literal(id)
)
from (values (''), ('AAAAAAAAAAAAAAAA'), ('aaaaaaaaaaaaaaa'), ('aaaaaaaaaaaaaaaa,bbbbbbbbbbbbbbbb'), (repeat('a', 5000))) as refused (id);

select throws_ok(
  $$ update public.job_position_risk_sheets set dismissed_suggestions = array['x']
     where job_position_id = 'f1f1f1f1-0000-4000-8000-000000000005' $$,
  '23514', null,
  'nor written past the function'
);

select throws_ok(
  $$ update public.client_workplaces set sanitary_facilities = '{toilet,toilet}'
     where id = 'a0a0a0a0-0000-4000-8000-000000000001' $$,
  '23514', null,
  'a workplace names each facility once'
);

select public.dismiss_risk_sheet_suggestion('f1f1f1f1-0000-4000-8000-000000000002', 'aaaaaaaaaaaaaaaa');

select results_eq(
  $$ select answers, dismissed_suggestions from public.job_position_risk_sheets
     where job_position_id = 'f1f1f1f1-0000-4000-8000-000000000002' $$,
  $$ values ('{}'::jsonb, '{aaaaaaaaaaaaaaaa}'::text[]) $$,
  'a post without answers keeps its dismissed suggestions too'
);

select throws_ok(
  $$ select public.dismiss_risk_sheet_suggestion('f1f1f1f1-0000-4000-8000-000000000003', 'aaaaaaaaaaaaaaaa') $$,
  'CLA01', null,
  'an archived client''s suggestions stay as they were'
);

select public.dismiss_risk_sheet_suggestion('f2f2f2f2-0000-4000-8000-000000000001', 'aaaaaaaaaaaaaaaa');
select public.restore_risk_sheet_suggestion('f2f2f2f2-0000-4000-8000-000000000001', 'bbbbbbbbbbbbbbbb');

update public.job_position_risk_sheets set answers = '{"shifts": 2}'
where job_position_id = 'f1f1f1f1-0000-4000-8000-000000000005';

select is(
  (select updated_at from public.job_position_risk_sheets where job_position_id = 'f1f1f1f1-0000-4000-8000-000000000005'),
  now(),
  'an answer changes it'
);

select lives_ok(
  $$ update public.client_workplaces
     set sanitary_facilities = '{}', other_sanitary_facilities = 'saună', sufficient_lighting = false, lighting_kind = 'mixed',
         room_size_varies = false, room_length_m = 5.2, room_width_m = 0.5, room_height_m = 1000
     where id = 'a0a0a0a0-0000-4000-8000-000000000001' $$,
  'a workplace holds its answers, with no facilities as one of them'
);

select results_eq(
  $$ select sanitary_facilities, other_sanitary_facilities, sufficient_lighting, lighting_kind, room_size_varies, room_length_m, room_width_m, room_height_m
     from public.client_workplace_list where id = 'a0a0a0a0-0000-4000-8000-000000000001' $$,
  $$ values ('{}'::text[], 'saună', false, 'mixed', false, 5.2, 0.5, 1000.0) $$,
  'which the list shows'
);

select throws_ok(
  format($$ update public.client_workplaces set %s where id = 'a0a0a0a0-0000-4000-8000-000000000001' $$, assignment),
  '23514', null,
  'a workplace refuses ' || assignment
)
from (values
  ('sanitary_facilities = ''{sauna}'''),
  ('other_sanitary_facilities = '' '''),
  ('lighting_kind = ''dim'''),
  ('room_length_m = 0.4'),
  ('room_height_m = 1000.1')
) as refused (assignment);

select lives_ok(
  $$ select public.apply_client_import('10000000-0000-4000-8000-000000000001', 0, '{
       "client": {},
       "workplaces": [{"key": "workplace-1", "id": "a0a0a0a0-0000-4000-8000-000000000001", "activity": "Sudură", "replace": ["activity"]}],
       "job_positions": [{"key": "position-1", "id": "f1f1f1f1-0000-4000-8000-000000000001", "name": "Sudor", "activities": "Sudură", "replace": ["activities"]}]
     }') $$,
  'an import completes the workplace and the post'
);

select results_eq(
  $$ select activity, sanitary_facilities, lighting_kind, room_length_m
     from public.client_workplaces where id = 'a0a0a0a0-0000-4000-8000-000000000001' $$,
  $$ values ('Sudură', '{}'::text[], 'mixed', 5.2) $$,
  'and leaves the answers of the workplace'
);

select is(
  (select answers from public.job_position_risk_sheets where job_position_id = 'f1f1f1f1-0000-4000-8000-000000000001'),
  '{"teamWork": true}',
  'and of the post'
);

delete from public.job_positions where id = 'f1f1f1f1-0000-4000-8000-000000000001';

select is_empty(
  $$ select 1 from public.job_positions where id = 'f1f1f1f1-0000-4000-8000-000000000001' $$,
  'a member deletes a post that has a sheet'
);

select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000002');

select is(
  (select dismissed_suggestions from public.job_position_risk_sheets where job_position_id = 'f2f2f2f2-0000-4000-8000-000000000001'),
  '{}',
  'another organization''s suggestions are out of reach'
);

select is_empty(
  $$ select 1 from public.job_position_risk_sheets where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  'the other organization reads none of these'
);

reset role;

select is_empty(
  $$ select 1 from public.job_position_risk_sheets where job_position_id = 'f1f1f1f1-0000-4000-8000-000000000001' $$,
  'a sheet goes with its post'
);

select set_config('role', 'anon', true);
select throws_ok('select 1 from public.job_position_risk_sheets', '42501', null, 'a visitor reads nothing');
select throws_ok(
  $$ select public.dismiss_risk_sheet_suggestion('f1f1f1f1-0000-4000-8000-000000000005', 'aaaaaaaaaaaaaaaa') $$,
  '42501', null,
  'and dismisses nothing'
);

reset role;

select results_eq(
  $$ select document_group::text, applies_when from public.built_in_document_types() where type_key = 'risk_factor_sheets' $$,
  $$ values ('documentation_set', 'always') $$,
  'every client gets document 14, whatever its headcount'
);

select results_eq(
  $$ select array_agg(type_key order by ordinality) from public.built_in_document_types() with ordinality
     where type_key in ('ssm_duties', 'risk_factor_sheets', 'signing_regulation_annex') $$,
  $$ values (array['ssm_duties', 'risk_factor_sheets', 'signing_regulation_annex']) $$,
  'document 14 comes between the duties and the annex on the electronic signature'
);

select * from finish();
rollback;
