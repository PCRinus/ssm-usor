begin;
select plan(48);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'specialist@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('cccccccc-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other-owner@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('dddddddd-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'head@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('eeeeeeee-0000-4000-8000-000000000005', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'leaving@test', 'x', now(), '{"provider":"email"}', '{}', now(), now());

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Org A'),
  ('22222222-0000-4000-8000-000000000002', 'Org B');

insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner'),
  ('bbbbbbbb-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'specialist'),
  ('dddddddd-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', 'specialist'),
  ('eeeeeeee-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000001', 'specialist'),
  ('cccccccc-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000002', 'owner');

update public.organizations
set head_of_service_name = 'Radu Probescu', head_of_service_user_id = 'dddddddd-0000-4000-8000-000000000004'
where id = '11111111-0000-4000-8000-000000000001';

create or replace function pg_temp.act_as(user_id text)
returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'app_metadata', '{"provider":"email"}'::jsonb)::text, true);
$$;

create or replace function pg_temp.as_postgres()
returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
$$;

create or replace function pg_temp.start(p_updated_at timestamptz, p_path text, p_requests jsonb, p_by uuid default 'aaaaaaaa-0000-4000-8000-000000000001', p_digest text default repeat('a', 64))
returns uuid language sql as $$
  select backup_version_id from (select ('f1f1f1f1-0000-4000-8000-' || left(md5(p_path), 12))::uuid as id) candidate
  cross join lateral public.start_itm_report_signing(
    '11111111-0000-4000-8000-000000000001', p_by, 2026::smallint, 1::smallint, p_updated_at,
    '{"rows":[]}'::jsonb, replace(p_path, split_part(p_path, '/', 4), candidate.id || '-v1.pdf'), p_digest,
    p_requests, candidate.id, 12000
  );
$$;

create or replace function pg_temp.report_updated_at()
returns timestamptz language sql as $$
  select updated_at from public.itm_reports
  where organization_id = '11111111-0000-4000-8000-000000000001' and year = 2026 and half = 1;
$$;

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select throws_ok(
  $$ select pg_temp.start(null, '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r1.pdf',
       '[{"slot":"head_of_service","signer_account_id":"dddddddd-0000-4000-8000-000000000004"}]') $$,
  '42501', null, 'signing is started by the API, not by a member''s own call'
);

select pg_temp.as_postgres();

insert into private.file_backup_deployment values (true);

select throws_ok(
  $$ select pg_temp.start(null, '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r1.pdf',
       '[{"slot":"head_of_service","signer_account_id":"dddddddd-0000-4000-8000-000000000004"}]',
       'bbbbbbbb-0000-4000-8000-000000000002') $$,
  '42501', 'not_owner', 'a specialist does not start signing'
);

select throws_ok(
  $$ select pg_temp.start(null, '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r1.pdf', '[]') $$,
  'ITM03', null, 'signing starts with at least one signer'
);

select throws_ok(
  $$ select pg_temp.start(null, '11111111-0000-4000-8000-000000000001/itm-reports/2026-2/r1.pdf',
       '[{"slot":"head_of_service","signer_account_id":"dddddddd-0000-4000-8000-000000000004"}]') $$,
  '23514', null, 'the file is stored under its own semester'
);

select throws_ok(
  $$ select pg_temp.start(null, '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r1.pdf',
       '[{"slot":"head_of_service","signer_account_id":"bbbbbbbb-0000-4000-8000-000000000002"}]') $$,
  'SIG05', 'signer_not_of_organization', 'the head of the service is the member linked to the role'
);

select throws_ok(
  $$ select pg_temp.start(null, '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r1.pdf',
       '[{"slot":"legal_representative","signer_account_id":"cccccccc-0000-4000-8000-000000000003"}]') $$,
  'SIG05', 'signer_not_of_organization', 'the certificate holder is a member of the organization'
);

select throws_ok(
  $$ select pg_temp.start(null, '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r1.pdf',
       '[{"slot":"trainer","signer_account_id":"dddddddd-0000-4000-8000-000000000004"}]') $$,
  'SIG03', 'slot_not_on_report', 'a report has only its two slots'
);

select is_empty($$ select from private.file_backup_versions $$, 'a refused freeze leaves no work');

select lives_ok(
  $$ select pg_temp.start(null, '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r1.pdf',
       '[{"slot":"legal_representative","signer_account_id":"bbbbbbbb-0000-4000-8000-000000000002"},
         {"slot":"head_of_service","signer_account_id":"dddddddd-0000-4000-8000-000000000004"}]') $$,
  'an owner starts signing a report not saved yet'
);

select results_eq(
  $$ select source_id::uuid, revision, path, sha256, size_bytes from private.file_backup_versions $$,
  $$ select id, 1, storage_path, digest, 12000::bigint from public.itm_report_signings $$,
  'freezing the report registers the exact first PDF'
);

select results_eq(
  $$ select g.round, g.version, g.started_by, r.frozen is not null, r.sent_on is null
     from public.itm_report_signings g join public.itm_reports r on r.id = g.itm_report_id $$,
  $$ values (1, 1, 'aaaaaaaa-0000-4000-8000-000000000001'::uuid, true, true) $$,
  'the report is frozen and the first round recorded'
);

select results_eq(
  $$ select slot::text, signer_account_id, client_id, state from public.signature_requests
     where itm_report_signing_id is not null order by slot $$,
  $$ values ('head_of_service', 'dddddddd-0000-4000-8000-000000000004'::uuid, null::uuid, 'pending'),
            ('legal_representative', 'bbbbbbbb-0000-4000-8000-000000000002'::uuid, null::uuid, 'pending') $$,
  'a request for each confirmed slot, without a client'
);

select throws_ok(
  $$ select pg_temp.start(pg_temp.report_updated_at(), '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r2.pdf',
       '[{"slot":"head_of_service","signer_account_id":"dddddddd-0000-4000-8000-000000000004"}]') $$,
  'ITM06', null, 'a report has one live round'
);

select throws_ok(
  $$ select pg_temp.start(now() - interval '1 day', '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r2.pdf',
       '[{"slot":"head_of_service","signer_account_id":"dddddddd-0000-4000-8000-000000000004"}]') $$,
  'ITM04', null, 'a report changed since the API read it does not start'
);

select pg_temp.as_postgres();

insert into public.itm_reports (id, organization_id, year, half) values
  ('b2b2b2b2-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 2026, 1);
insert into public.itm_report_signings (id, organization_id, itm_report_id, year, half, round, storage_path, digest) values
  ('b3b3b3b3-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'b2b2b2b2-0000-4000-8000-000000000001',
   2026, 1, 1, '22222222-0000-4000-8000-000000000002/itm-reports/2026-1/r1.pdf', repeat('b', 64));

select pg_temp.act_as('eeeeeeee-0000-4000-8000-000000000005');

select is_empty(
  $$ select 1 from public.signature_requests where itm_report_signing_id is not null $$,
  'a specialist reads none of the report''s requests not addressed to them'
);

select is_empty(
  $$ select 1 from public.itm_report_signings $$,
  'nor its signing'
);

select pg_temp.act_as('dddddddd-0000-4000-8000-000000000004');

select results_eq(
  $$ select slot::text from public.signature_requests where itm_report_signing_id is not null $$,
  $$ values ('head_of_service') $$,
  'the head of the service reads their own request'
);

select results_eq(
  $$ select year::int, half::int, round from public.itm_report_signings $$,
  $$ values (2026, 1, 1) $$,
  'and the signing it is on, with its semester'
);

select results_eq(
  $$ select kind, client_id, slots, signature_count, worker_count, semester_year::int, semester_half::int, day,
            jsonb_array_length(requests), workers
     from public.signature_list $$,
  $$ values ('itm_report', null::uuid, array['head_of_service'], 1, 0, 2026, 1, '2026-06-30'::date, 1, '[]'::jsonb) $$,
  'the report is on their signatures list'
);

select is_empty(
  $$ select 1 from public.itm_reports $$,
  'without opening the report'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select results_eq(
  $$ select count(*)::int from public.signature_requests where itm_report_signing_id is not null $$,
  $$ values (2) $$,
  'the owner reads the requests of their organization''s report'
);

select results_eq(
  $$ select organization_id from public.itm_report_signings $$,
  $$ values ('11111111-0000-4000-8000-000000000001'::uuid) $$,
  'and only their organization''s signings'
);

select throws_ok(
  $$ insert into public.signature_requests (organization_id, itm_report_signing_id, slot, signer_account_id, issued_by)
     select organization_id, id, 'head_of_service', 'dddddddd-0000-4000-8000-000000000004', auth.uid()
     from public.itm_report_signings $$,
  '42501', null, 'a member issues no report request outside the start'
);

select pg_temp.as_postgres();

select throws_ok(
  $$ insert into public.signature_requests (organization_id, test_sheet_id, slot)
     values ('11111111-0000-4000-8000-000000000001', gen_random_uuid(), 'examiner') $$,
  '23514', null, 'a client''s document still has its client on the request'
);

insert into public.signing_sessions (id, account_id, place, channel, address, code_hash, verified_at) values
  ('5e5e5e5e-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000004', 'app', 'email', 'head@test', 'hash', now()),
  ('5e5e5e5e-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'app', 'email', 'specialist@test', 'hash', now());

insert into public.signing_session_items (session_id, position, request_id)
select '5e5e5e5e-0000-4000-8000-000000000001', 0, id from public.signature_requests where slot::text = 'head_of_service';
insert into public.signing_session_items (session_id, position, request_id)
select '5e5e5e5e-0000-4000-8000-000000000002', 0, id from public.signature_requests where slot::text = 'legal_representative';


create or replace function pg_temp.sign(p_slot text, p_account uuid, p_session uuid, p_address text)
returns boolean language sql as $$
  select committed from public.signature_requests q cross join lateral public.finalize_signature(
    q.id, q.itm_report_signing_id, 1, '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/' || q.itm_report_signing_id || '-v2-abcde123.pdf',
    jsonb_build_object(
      'signer_account_id', p_account, 'signer_name', 'Semnatar', 'slot', p_slot, 'channel', 'email',
      'address', p_address, 'signed_at', now(), 'digest_before', repeat('a', 64),
      'digest_after', repeat('c', 64), 'certificate_serial', '01', 'signing_session_id', p_session
    ), 12345
  )
  where q.slot::text = p_slot and q.itm_report_signing_id is not null and q.state = 'pending';
$$;

select throws_ok(
  $$ select pg_temp.sign('head_of_service', 'dddddddd-0000-4000-8000-000000000004', '5e5e5e5e-0000-4000-8000-000000000002', 'specialist@test') $$,
  'SIG09', 'session_mismatch', 'a signature needs the signer''s own session'
);

select results_eq(
  $$ select version, digest, certified_at is null from public.itm_report_signings
     where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  $$ values (1, repeat('a', 64), true) $$, 'a rejected signature leaves the ITM report untouched'
);

select lives_ok(
  $$ select pg_temp.sign('head_of_service', 'dddddddd-0000-4000-8000-000000000004', '5e5e5e5e-0000-4000-8000-000000000001', 'head@test') $$,
  'the head of the service signs'
);
select results_eq(
  $$ select file_role, source_id::uuid, revision, sha256, size_bytes from private.file_backup_versions order by revision $$,
  $$ select 'itm-report'::text, itm_report_signing_id, 1, digest_before, 12000::bigint from public.itm_report_signatures
     union all select 'itm-report', itm_report_signing_id, 2, digest_after, 12345::bigint from public.itm_report_signatures $$,
  'the signing round keeps both sides of the signature'
);
select is(
  pg_temp.start(null, '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r1.pdf',
    '[{"slot":"legal_representative","signer_account_id":"bbbbbbbb-0000-4000-8000-000000000002"},
      {"slot":"head_of_service","signer_account_id":"dddddddd-0000-4000-8000-000000000004"}]'),
  (select version_id from private.file_backup_versions where revision = 1),
  'a lost start response can be replayed after signing without restarting the round'
);
savepoint disabled_replay;
delete from private.file_backup_deployment;
select throws_ok(
  $$ select pg_temp.start(null, '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r1.pdf',
       '[{"slot":"head_of_service","signer_account_id":"dddddddd-0000-4000-8000-000000000004"}]',
       p_digest => repeat('c', 64)) $$,
  'P0001', 'invalid_signed_file_digest', 'a delayed replay must match the initial digest even without a ledger'
);
rollback to disabled_replay;

select results_eq(
  $$ select q.state, s.code_verified_at is not null
     from public.signature_requests q join public.itm_report_signatures s on s.request_id = q.id $$,
  $$ values ('signed', true) $$,
  'the request is settled and the evidence takes the session''s times'
);

select throws_ok(
  $$ update public.itm_report_signatures set signer_name = 'Altcineva' $$,
  'SIG06', null, 'the evidence is written once'
);

select results_eq(
  $$ select version, digest, certified_at is not null from public.itm_report_signings
     where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  $$ values (2, repeat('c', 64), true) $$, 'the signature and the new version commit together'
);

select throws_ok(
  $$ update public.itm_report_signings set version = version + 2
     where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  'ITM01', null, 'one version at a time'
);

select throws_ok(
  $$ delete from public.itm_report_signings where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  'ITM01', null, 'a signing is kept'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select throws_ok(
  $$ update public.itm_reports set format = 'standard' where year = 2026 and half = 1 $$,
  'ITM02', null, 'the format no longer changes once signing has started'
);

select lives_ok(
  $$ update public.itm_reports set sent_on = '2026-07-10', itm_registration_number = '12/2026' where year = 2026 and half = 1 $$,
  'marking it sent changes nothing signed'
);

select results_eq(
  $$ select count(*)::int from public.itm_report_signings where voided_at is null $$,
  $$ values (1) $$,
  'so the round stays'
);

select lives_ok(
  $$ update public.itm_reports set sent_on = null, itm_registration_number = null where year = 2026 and half = 1 $$,
  'and the mark is undone'
);

select lives_ok(
  $$ update public.itm_reports set frozen = null, frozen_at = null, report_number = '13' where year = 2026 and half = 1 $$,
  'the owner changes the report'
);

select results_eq(
  $$ select void_reason from public.itm_report_signings where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  $$ values ('report_changed') $$,
  'which voids the round'
);

select results_eq(
  $$ select slot::text, state, void_reason from public.signature_requests
     where itm_report_signing_id is not null order by slot $$,
  $$ values ('head_of_service', 'void', 'report_changed'), ('legal_representative', 'void', 'report_changed') $$,
  'with its requests, the one signed too, whose evidence stays'
);

select pg_temp.as_postgres();

select throws_ok(
  $$ insert into public.itm_report_signatures (
       organization_id, itm_report_signing_id, slot, request_id, signer_account_id, signer_name,
       channel, address, digest_before, digest_after, certificate_serial, signing_session_id
     )
     select q.organization_id, q.itm_report_signing_id, q.slot, q.id, q.signer_account_id, 'Semnatar',
            'email', 'specialist@test', repeat('a', 64), repeat('c', 64), '01', '5e5e5e5e-0000-4000-8000-000000000002'
     from public.signature_requests q where q.slot::text = 'legal_representative' $$,
  'SIG08', 'request_not_pending', 'nothing is left to sign on the void round'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select lives_ok(
  $$ update public.itm_reports set format = 'standard' where year = 2026 and half = 1 $$,
  'with no live round, the format changes again'
);

select pg_temp.as_postgres();

select lives_ok(
  $$ select pg_temp.start(pg_temp.report_updated_at(), '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/r2.pdf',
       '[{"slot":"legal_representative","signer_account_id":"dddddddd-0000-4000-8000-000000000004"},
         {"slot":"head_of_service","signer_account_id":"dddddddd-0000-4000-8000-000000000004"}]') $$,
  'the next start is a new round, and one person may hold both slots'
);

select results_eq(
  $$ select round from public.itm_report_signings
     where organization_id = '11111111-0000-4000-8000-000000000001' and voided_at is null $$,
  $$ values (2) $$,
  'round two'
);

select pg_temp.as_postgres();

update public.organizations set head_of_service_user_id = null, head_of_service_name = 'Altcineva'
where id = '11111111-0000-4000-8000-000000000001';

select results_eq(
  $$ select q.slot::text, q.state, q.void_reason from public.signature_requests q
     join public.itm_report_signings g on g.id = q.itm_report_signing_id
     where g.round = 2 order by 1 $$,
  $$ values ('head_of_service', 'void', 'signer_left'), ('legal_representative', 'pending', null) $$,
  'a head of the service unlinked no longer signs as head'
);

delete from public.organization_members where user_id = 'dddddddd-0000-4000-8000-000000000004';

select results_eq(
  $$ select count(*)::int from public.signature_requests q
     join public.itm_report_signings g on g.id = q.itm_report_signing_id
     where g.round = 2 and q.state = 'pending' $$,
  $$ values (0) $$,
  'a member who leaves signs nothing more'
);

select * from finish();
rollback;
