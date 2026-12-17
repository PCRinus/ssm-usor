begin;
select plan(11);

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

create or replace function pg_temp.start_in(p_half smallint, p_path text, p_requests jsonb, p_frozen jsonb default '{"rows":[]}')
returns uuid language sql as $$
  select backup_version_id from (select ('f1f1f1f1-0000-4000-8000-' || left(md5(p_path), 12))::uuid as id) candidate
  cross join lateral public.start_itm_report_signing(
    '11111111-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
    2026::smallint, p_half,
    (select updated_at from public.itm_reports
     where organization_id = '11111111-0000-4000-8000-000000000001' and year = 2026 and half = p_half),
    p_frozen, replace(p_path, split_part(p_path, '/', 4), candidate.id || '-v1.pdf'), repeat('a', 64),
    p_requests, candidate.id, 12000
  );
$$;

create or replace function pg_temp.start(p_path text, p_signer uuid, p_frozen jsonb default '{"rows":[]}')
returns uuid language sql as $$
  select pg_temp.start_in(
    1::smallint, p_path,
    jsonb_build_array(jsonb_build_object('slot', 'head_of_service', 'signer_account_id', p_signer)),
    p_frozen
  );
$$;

create or replace function pg_temp.sign(p_half smallint, p_slot text, p_account uuid, p_address text)
returns void language plpgsql as $$
declare
  request public.signature_requests;
  session_id uuid := gen_random_uuid();
begin
  select q.* into request
  from public.signature_requests q
  join public.itm_report_signings g on g.id = q.itm_report_signing_id
  where g.half = p_half and g.voided_at is null and q.slot::text = p_slot and q.state = 'pending';
  insert into public.signing_sessions (id, account_id, place, channel, address, code_hash, verified_at)
  values (session_id, p_account, 'app', 'email', p_address, 'hash', now());
  insert into public.signing_session_items (session_id, position, request_id)
  values (session_id, 0, request.id);
  insert into public.itm_report_signatures (
    organization_id, itm_report_signing_id, slot, request_id, signer_account_id, signer_name,
    channel, address, digest_before, digest_after, certificate_serial, signing_session_id
  )
  values (
    request.organization_id, request.itm_report_signing_id, request.slot, request.id, p_account,
    'Semnatar', 'email', p_address, repeat('a', 64), repeat('c', 64), '01', session_id
  );
end;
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

select pg_temp.sign(1::smallint, 'head_of_service', 'dddddddd-0000-4000-8000-000000000004', 'head@test');

select lives_ok(
  $$ select pg_temp.start('11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r3.pdf',
       'dddddddd-0000-4000-8000-000000000004') $$,
  'a round signed in one slot and left to paper in the other is started over'
);

select results_eq(
  $$ select g.round, g.void_reason, q.state from public.signature_requests q
     join public.itm_report_signings g on g.id = q.itm_report_signing_id
     where g.round > 1 order by g.round $$,
  $$ values (2, 'restarted'::text, 'signed'::text), (3, null::text, 'pending'::text) $$,
  'the signed round is voided as restarted, and the new round asks the signer again'
);

select lives_ok(
  $$ select pg_temp.start_in(
       2::smallint, '11111111-0000-4000-8000-000000000001/itm-reports/2026-2/r1.pdf',
       '[{"slot":"legal_representative","signer_account_id":"aaaaaaaa-0000-4000-8000-000000000001"},
         {"slot":"head_of_service","signer_account_id":"dddddddd-0000-4000-8000-000000000004"}]') $$,
  'a round asking both slots starts'
);

select pg_temp.sign(2::smallint, 'legal_representative', 'aaaaaaaa-0000-4000-8000-000000000001', 'owner@test');
select pg_temp.sign(2::smallint, 'head_of_service', 'dddddddd-0000-4000-8000-000000000004', 'head@test');

select throws_ok(
  $$ select pg_temp.start_in(
       2::smallint, '11111111-0000-4000-8000-000000000001/itm-reports/2026-2/r2.pdf',
       '[{"slot":"head_of_service","signer_account_id":"dddddddd-0000-4000-8000-000000000004"}]') $$,
  'ITM07', 'itm_report_signed', 'a round signed in both slots is not started over'
);

select throws_ok(
  $$ update public.itm_report_signings set voided_at = now(), void_reason = 'something_else'
     where half = 1 and voided_at is null $$,
  '23514', null, 'a round is voided only by a change to the report or by a restart'
);

select * from finish();
rollback;
