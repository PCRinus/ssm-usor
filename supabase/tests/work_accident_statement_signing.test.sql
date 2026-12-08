begin;
select plan(37);

create function pg_temp.key(n integer) returns uuid language sql immutable as $$
  select ('a1c00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.act_as(n integer) returns void language sql as $$
  select set_config('role', case when n is null then 'postgres' else 'authenticated' end, true),
    set_config('request.jwt.claims', case when n is null then '' else
      json_build_object('sub', pg_temp.key(n), 'role', 'authenticated',
        'app_metadata', '{"provider":"email"}'::jsonb)::text end, true);
$$;
create function pg_temp.prefix(n integer) returns text language sql stable as $$
  select storage_prefix from public.work_accident_statements where id = pg_temp.key(n);
$$;

insert into auth.users (id, email, raw_app_meta_data)
select pg_temp.key(n), 'statement-signing-' || n || '@example.test', '{"provider":"email"}'
from generate_series(1, 6) n;
insert into public.organizations (id, name) values (pg_temp.key(10), 'Siguranța Muncii Consult');
insert into public.organization_members (user_id, organization_id, role)
values (pg_temp.key(1), pg_temp.key(10), 'owner'), (pg_temp.key(2), pg_temp.key(10), 'specialist');
insert into public.clients (id, organization_id, legal_name, cui, stage)
values (pg_temp.key(20), pg_temp.key(10), 'Rapid Livrări S.R.L.', '1590082', 'client');
insert into public.employees (id, organization_id, client_id, first_name, last_name, job_title, hired_at)
values (pg_temp.key(30), pg_temp.key(10), pg_temp.key(20), 'Andrei', 'Mihăilescu', 'Șofer', '2023-03-15'),
  (pg_temp.key(31), pg_temp.key(10), pg_temp.key(20), 'Ioana', 'Pătrașcu', 'Gestionar', '2022-03-03');
insert into public.client_participants (id, organization_id, client_id, kind, employee_id, user_id, full_name)
values (pg_temp.key(35), pg_temp.key(10), pg_temp.key(20), 'employee', pg_temp.key(30), pg_temp.key(4), null),
  (pg_temp.key(36), pg_temp.key(10), pg_temp.key(20), 'employee', pg_temp.key(31), pg_temp.key(5), null);
insert into public.work_accident_cases
  (id, organization_id, client_id, kind, occurred_at, outside_company_name, outside_address, description, suggested_route, start)
select pg_temp.key(n), pg_temp.key(10), pg_temp.key(20), 'accident', now() - interval '40 days',
  'Imobiliara Nord S.R.L.', 'Cluj-Napoca', 'A călcat pe un capac de canal nefixat.', 'commission', 'event'
from generate_series(40, 42) n;
insert into public.work_accident_victims (id, organization_id, client_id, case_id, employee_id, consequence)
values (pg_temp.key(50), pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(30), 'temporary_incapacity'),
  (pg_temp.key(51), pg_temp.key(10), pg_temp.key(20), pg_temp.key(41), pg_temp.key(30), 'temporary_incapacity');
insert into public.work_accident_commission_members
  (organization_id, client_id, case_id, user_id, role, sort_order)
values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(1), 'chair', 0);
insert into public.work_accident_statements (id, organization_id, client_id, case_id, employee_id, victim_id, role)
values (pg_temp.key(60), pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(31), null, 'witness'),
  (pg_temp.key(61), pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(30), pg_temp.key(50), 'victim'),
  (pg_temp.key(62), pg_temp.key(10), pg_temp.key(20), pg_temp.key(41), pg_temp.key(31), null, 'witness'),
  (pg_temp.key(63), pg_temp.key(10), pg_temp.key(20), pg_temp.key(42), pg_temp.key(31), null, 'witness');
update public.work_accident_statements set id_photo_path = storage_prefix || '/id-photo'
where id in (pg_temp.key(60), pg_temp.key(61), pg_temp.key(62), pg_temp.key(63));
insert into public.signing_sessions (id, account_id, channel, address, code_hash, place, participant_id, verified_at)
values (pg_temp.key(70), pg_temp.key(5), 'sms', '+40731000902', 'x', 'portal', pg_temp.key(36), now()),
  (pg_temp.key(71), pg_temp.key(2), 'email', 'statement-signing-2@example.test', 'x', 'app', null, now()),
  (pg_temp.key(72), pg_temp.key(1), 'email', 'statement-signing-1@example.test', 'x', 'app', null, now()),
  (pg_temp.key(73), pg_temp.key(4), 'sms', '+40731000640', 'x', 'portal', pg_temp.key(35), now());

select throws_ok(
  $$ insert into public.signing_session_items (session_id, position, statement_id, statement_party)
     values (pg_temp.key(70), 0, pg_temp.key(60), 'declarant') $$,
  '23514', null, 'a statement item pins the digest of what was shown');
select throws_ok(
  $$ insert into public.signing_session_items (session_id, position, statement_id, statement_party, statement_digest, request_id)
     values (pg_temp.key(70), 0, pg_temp.key(60), 'declarant', repeat('a', 64), gen_random_uuid()) $$,
  '23514', null, 'an item is of one kind only');
insert into public.signing_session_items (session_id, position, statement_id, statement_party, statement_digest)
values (pg_temp.key(70), 0, pg_temp.key(60), 'declarant', repeat('a', 64)),
  (pg_temp.key(71), 0, pg_temp.key(60), 'commission_member', repeat('b', 64)),
  (pg_temp.key(72), 0, pg_temp.key(60), 'commission_member', repeat('c', 64)),
  (pg_temp.key(73), 0, pg_temp.key(61), 'declarant', repeat('d', 64));

create function pg_temp.evidence(statement_n integer, case_n integer, party text, session_n integer,
  signer_n integer, channel text, address text, filename text, attested boolean default true)
returns void language sql as $$
  insert into public.work_accident_statement_signatures
    (organization_id, client_id, case_id, statement_id, party, document, storage_path, printed_data,
     signer_account_id, signer_name, channel, address, code_sent_at, code_verified_at, digest_before,
     digest_after, certificate_serial, signing_session_id, attested_original_path, attested_original_digest)
  values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(case_n), pg_temp.key(statement_n), party,
    case party when 'declarant' then 'statement' else 'typed_copy' end,
    pg_temp.prefix(statement_n) || '/' || filename, '{"text":"Am văzut cum a căzut."}', pg_temp.key(signer_n),
    'Semnatar', channel, address, now(), now(), repeat('0', 64), repeat('1', 64), '01', pg_temp.key(session_n),
    case when party = 'commission_member' and attested then pg_temp.prefix(statement_n) || '/attested-original-0a1b2c3d.pdf' end,
    case when party = 'commission_member' and attested then repeat('2', 64) end);
$$;

select throws_ok(
  $$ select pg_temp.evidence(60, 40, 'declarant', 73, 4, 'sms', '+40731000640', 'signed-0a1b2c3d.pdf') $$,
  'WAS03', null, 'another worker cannot sign a statement addressed to someone else');
select throws_ok(
  $$ select pg_temp.evidence(60, 40, 'commission_member', 72, 1, 'email', 'statement-signing-1@example.test', 'typed-copy-0a1b2c3d.pdf') $$,
  'WAS03', null, 'a requested statement cannot be put in the dossier');
select throws_ok(
  $$ select pg_temp.evidence(60, 40, 'declarant', 70, 5, 'sms', '+40731000902', 'signed-0a1b2c3d.pdf') $$,
  'WAS06', null, 'a statement cannot be signed without an agreement');
insert into public.employee_signing_agreements (employee_id, organization_id, client_id, state, signed_at)
values (pg_temp.key(31), pg_temp.key(10), pg_temp.key(20), 'signed_on_paper', now());
select throws_ok(
  $$ select pg_temp.evidence(60, 40, 'declarant', 70, 5, 'sms', '+40731000902', 'signed-0a1b2c3d.pdf') $$,
  'WAS06', null, 'an agreement recorded without a version defaults to the old text');
update public.employee_signing_agreements set text_version = 2, state = 'withdrawn'
where employee_id = pg_temp.key(31);
select throws_ok(
  $$ select pg_temp.evidence(60, 40, 'declarant', 70, 5, 'sms', '+40731000902', 'signed-0a1b2c3d.pdf') $$,
  'SIG05', null, 'a withdrawn version 2 agreement cannot authorize a signature');
select throws_ok(
  $$ insert into public.work_accident_statements (organization_id, client_id, case_id, employee_id, role)
     values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(41), pg_temp.key(31), 'witness') $$,
  'SIG05', null, 'a withdrawn agreement routes new requests to paper');
update public.employee_signing_agreements set state = 'signed_on_paper'
where employee_id = pg_temp.key(31);
select throws_ok(
  $$ select pg_temp.evidence(60, 40, 'declarant', 70, 5, 'sms', '+40731000902', 'signed.pdf') $$,
  '22023', null, 'the signed statement is stored at a name of its attempt');
select throws_ok(
  $$ select pg_temp.evidence(60, 40, 'declarant', 70, 5, 'sms', '+40731000902', 'signed-attempt.pdf') $$,
  '22023', null, 'an attempt''s file is named by its own hexadecimal suffix');
select lives_ok(
  $$ select pg_temp.evidence(60, 40, 'declarant', 70, 5, 'sms', '+40731000902', 'signed-0a1b2c3d.pdf') $$,
  'the declarant signs their requested statement, in a file of the attempt''s own');
select is((select state::text || ' ' || (signed_pdf_path = storage_prefix || '/signed-0a1b2c3d.pdf')::text
  from public.work_accident_statements where id = pg_temp.key(60)), 'signed true',
  'the signature moves the statement to signed, with its file');
select throws_ok(
  $$ select pg_temp.evidence(60, 40, 'declarant', 70, 5, 'sms', '+40731000902', 'signed-0a1b2c3d.pdf') $$,
  'WAS03', null, 'a statement is signed once');

select pg_temp.act_as(1);
select throws_ok(
  $$ update public.work_accident_statements set statement_text = 'Altceva.' where id = pg_temp.key(60) $$,
  'WAS01', null, 'a signed statement never changes');
select is((select count(*) from public.work_accident_statement_signatures), 1::bigint,
  'members read the evidence of their organization');
select throws_ok(
  $$ update public.work_accident_statement_signatures set signer_name = 'Alt nume' $$,
  '42501', null, 'members cannot rewrite the evidence');
select pg_temp.act_as(5);
select is((select count(*) from public.work_accident_statement_signatures), 0::bigint,
  'a participant does not read the evidence table');
select pg_temp.act_as(null);

select throws_ok(
  $$ update public.work_accident_statement_signatures set signer_name = 'Alt nume' $$,
  'SIG06', null, 'the evidence is written once, even for the secret key');
select throws_ok(
  $$ select pg_temp.evidence(60, 40, 'commission_member', 71, 2, 'email', 'statement-signing-2@example.test', 'typed-copy-0a1b2c3d.pdf') $$,
  'WAS03', null, 'a member outside the commission cannot put a statement in the dossier');
select throws_ok(
  $$ select pg_temp.evidence(60, 40, 'commission_member', 70, 1, 'sms', '+40731000902', 'typed-copy-0a1b2c3d.pdf') $$,
  'SIG09', null, 'the member signs only in a session of their own that lists the statement');
select throws_ok(
  $$ select pg_temp.evidence(60, 40, 'commission_member', 72, 1, 'email', 'statement-signing-1@example.test', 'typed-copy-0a1b2c3d.pdf', false) $$,
  'WAS03', null, 'electronic filing requires the attested original too');
select lives_ok(
  $$ select pg_temp.evidence(60, 40, 'commission_member', 72, 1, 'email', 'statement-signing-1@example.test', 'typed-copy-0a1b2c3d.pdf') $$,
  'a commission member puts the signed statement in the dossier');
select is((select state::text || ' ' || (filed_by = pg_temp.key(1))::text || ' ' ||
    (typed_copy_path = storage_prefix || '/typed-copy-0a1b2c3d.pdf')::text || ' ' ||
    (signed_pdf_path = storage_prefix || '/attested-original-0a1b2c3d.pdf')::text
  from public.work_accident_statements where id = pg_temp.key(60)), 'in_dossier true true true',
  'filing records who filed it, the certified copy and the attested original');

select throws_ok(
  $$ select public.prepare_work_accident_delete(pg_temp.key(20), pg_temp.key(40)) $$,
  'WAS05', null, 'a case holding signed statements is not deleted, so its files stay');

select is((select count(*) from public.work_accident_id_photos_due()), 0::bigint,
  'no photo is due while every case is open and nothing was voided');
update public.work_accident_statements
set state = 'voided', voided_at = now() - interval '31 days', voided_by = pg_temp.key(1), void_reason = 'Greșit.'
where id = pg_temp.key(61);
select is((select array_agg(statement_id) from public.work_accident_id_photos_due()), array[pg_temp.key(61)],
  'the photo of a statement voided 30 days ago is due');
update public.work_accident_cases set itm_approval_received_on = current_date where id = pg_temp.key(40);
select is((select count(*) from public.work_accident_id_photos_due()), 2::bigint,
  'every photo of a case is due once the ITM approves its dossier');
update public.work_accident_statements set state = 'on_paper' where id = pg_temp.key(62);
insert into public.work_accident_sendings (organization_id, client_id, case_id, step, sent_on, recipient, channel)
values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(41), 'dossier_to_itm', current_date - 35, 'ITM Cluj', 'post');
update public.work_accident_cases set ending = 'not_work_accident', closed_at = now() - interval '20 days'
where id = pg_temp.key(41);
select ok(pg_temp.key(62) not in (select statement_id from public.work_accident_id_photos_due()),
  'a filed dossier with no approval keeps the photo in the first 30 days after closure');
select ok(pg_temp.key(62) in (select statement_id from public.work_accident_id_photos_due(now() + interval '11 days')),
  'the photo of a paper statement is due 30 days after a sent case ends without an approval');
update public.work_accident_cases set ending = 'not_work_accident', closed_at = now() where id = pg_temp.key(42);
select ok(pg_temp.key(63) in (select statement_id from public.work_accident_id_photos_due()),
  'the photos of a case that ended with no dossier sent are due');
update public.work_accident_statements set id_photo_path = null, id_photo_deleted_at = now()
where id = pg_temp.key(63);
select is((select count(*) from public.work_accident_id_photos_due()), 2::bigint,
  'a deleted photo is not due again, even on a closed case');

insert into public.work_accident_statements (organization_id, client_id, case_id, employee_id, role)
values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(31), 'witness');
select pg_temp.act_as(1);
select throws_ok(
  $$ select public.void_work_accident_statement(pg_temp.key(20), pg_temp.key(40), pg_temp.key(60),
       'signed', 'Stare veche', true) $$,
  'WAS03', null, 'a stale void request reports the changed state');
select throws_ok(
  $$ select public.void_work_accident_statement(pg_temp.key(20), pg_temp.key(40), pg_temp.key(60),
       'in_dossier', 'A doua cerere', true) $$,
  '23505', null, 'a void and its replacement fail together when another request exists');
select is((select state::text from public.work_accident_statements where id = pg_temp.key(60)),
  'in_dossier', 'the failed replacement leaves the original in the dossier');

select pg_temp.act_as(null);
-- The writes above left deferred checks queued; a real deletion runs in a transaction of its own.
set constraints all immediate;
update public.clients set archived_at = now() where id = pg_temp.key(20);
select lives_ok(
  $$ select * from public.delete_archived_client(pg_temp.key(10), pg_temp.key(20)) $$,
  'an archived client whose cases hold signed statements is deleted');
select is((select count(*) from public.work_accident_statement_signatures where client_id = pg_temp.key(20)),
  0::bigint, 'the deletion takes the statements’ signature evidence with it');
select ok(not exists (select 1 from public.clients where id = pg_temp.key(20)), 'the client is gone');

select * from finish();
rollback;
