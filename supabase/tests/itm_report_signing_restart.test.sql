begin;
select plan(7);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('dddddddd-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'head@test', 'x', now(), '{"provider":"email"}', '{}', now(), now());

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Org A');

insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner'),
  ('dddddddd-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', 'specialist');

update public.organizations
set head_of_service_name = 'Radu Probescu', head_of_service_user_id = 'dddddddd-0000-4000-8000-000000000004'
where id = '11111111-0000-4000-8000-000000000001';

create or replace function pg_temp.start(p_path text, p_signer uuid, p_frozen jsonb default '{"rows":[]}')
returns uuid language sql as $$
  select (public.start_itm_report_signing(
    '11111111-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
    2026::smallint, 1::smallint,
    (select updated_at from public.itm_reports
     where organization_id = '11111111-0000-4000-8000-000000000001' and year = 2026 and half = 1),
    p_frozen, p_path, repeat('a', 64),
    jsonb_build_array(jsonb_build_object('slot', 'head_of_service', 'signer_account_id', p_signer))
  )).id;
$$;

select lives_ok(
  $$ select pg_temp.start('11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r1.pdf',
       'dddddddd-0000-4000-8000-000000000004') $$,
  'the first round starts'
);

select throws_ok(
  $$ select pg_temp.start('11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r2.pdf',
       'dddddddd-0000-4000-8000-000000000004') $$,
  'ITM06', null, 'a round with a request still pending is not started over'
);

update public.organizations set head_of_service_user_id = null
where id = '11111111-0000-4000-8000-000000000001';
update public.organizations set head_of_service_user_id = 'dddddddd-0000-4000-8000-000000000004'
where id = '11111111-0000-4000-8000-000000000001';

select lives_ok(
  $$ select pg_temp.start('11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r2.pdf',
       'dddddddd-0000-4000-8000-000000000004', '{"rows":[],"reportNumber":"7"}') $$,
  'a round with nothing pending is started over'
);

select results_eq(
  $$ select round, voided_at is not null, void_reason from public.itm_report_signings order by round $$,
  $$ values (1, true, 'restarted'::text), (2, false, null::text) $$,
  'the earlier round is voided as restarted, and the new one is live'
);

select results_eq(
  $$ select g.round, q.state, q.void_reason from public.signature_requests q
     join public.itm_report_signings g on g.id = q.itm_report_signing_id order by g.round $$,
  $$ values (1, 'void'::text, 'signer_left'::text), (2, 'pending'::text, null::text) $$,
  'the earlier request keeps its own void, and the new round asks again'
);

select is(
  (select frozen ->> 'reportNumber' from public.itm_reports
   where organization_id = '11111111-0000-4000-8000-000000000001'),
  '7',
  'the new round signs the values it was started with'
);

select throws_ok(
  $$ update public.itm_report_signings set voided_at = now(), void_reason = 'something_else'
     where round = 2 $$,
  '23514', null, 'a round is voided only by a change to the report or by a restart'
);

select * from finish();
rollback;
