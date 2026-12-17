begin;
select plan(27);

create function pg_temp.key(n integer) returns uuid language sql immutable as $$
  select ('a1e00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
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
select pg_temp.key(n), 'minor-filing-' || n || '@example.test', '{"provider":"email"}'
from generate_series(1, 6) n;
insert into public.organizations (id, name) values (pg_temp.key(10), 'Siguranța Muncii Consult');
insert into public.organization_members (user_id, organization_id, role)
values (pg_temp.key(1), pg_temp.key(10), 'owner'),
  (pg_temp.key(2), pg_temp.key(10), 'specialist'),
  (pg_temp.key(3), pg_temp.key(10), 'specialist');
insert into public.clients (id, organization_id, legal_name, cui, stage)
values (pg_temp.key(20), pg_temp.key(10), 'Rapid Livrări S.R.L.', '1590082', 'client');
insert into public.employees (id, organization_id, client_id, first_name, last_name, job_title, hired_at)
values (pg_temp.key(30), pg_temp.key(10), pg_temp.key(20), 'Andrei', 'Mihăilescu', 'Șofer', '2023-03-15'),
  (pg_temp.key(31), pg_temp.key(10), pg_temp.key(20), 'Ioana', 'Pătrașcu', 'Gestionar', '2022-03-03'),
  (pg_temp.key(32), pg_temp.key(10), pg_temp.key(20), 'Florin', 'Stan', 'Curier', '2024-02-01');
insert into public.client_participants (id, organization_id, client_id, kind, employee_id, user_id, full_name)
values (pg_temp.key(35), pg_temp.key(10), pg_temp.key(20), 'employee', pg_temp.key(30), pg_temp.key(4), null),
  (pg_temp.key(36), pg_temp.key(10), pg_temp.key(20), 'employee', pg_temp.key(31), pg_temp.key(5), null),
  (pg_temp.key(37), pg_temp.key(10), pg_temp.key(20), 'employee', pg_temp.key(32), pg_temp.key(6), null);
insert into public.employee_signing_agreements (employee_id, organization_id, client_id, state, text_version, signed_at)
values (pg_temp.key(30), pg_temp.key(10), pg_temp.key(20), 'signed_on_paper', 2, now()),
  (pg_temp.key(31), pg_temp.key(10), pg_temp.key(20), 'signed_on_paper', 2, now()),
  (pg_temp.key(32), pg_temp.key(10), pg_temp.key(20), 'signed_on_paper', 2, now());

insert into public.work_accident_cases
  (id, organization_id, client_id, kind, occurred_at, outside_company_name, outside_address, description, suggested_route, start)
values
  (pg_temp.key(40), pg_temp.key(10), pg_temp.key(20), 'accident', now() - interval '2 days',
    'Imobiliara Nord S.R.L.', 'Cluj-Napoca', 'Zgârietură la mână.', 'minor', 'event'),
  (pg_temp.key(41), pg_temp.key(10), pg_temp.key(20), 'accident', now() - interval '2 days',
    'Imobiliara Nord S.R.L.', 'Cluj-Napoca', 'Entorsă gleznă.', 'commission', 'event'),
  (pg_temp.key(42), pg_temp.key(10), pg_temp.key(20), 'accident', now() - interval '2 days',
    'Imobiliara Nord S.R.L.', 'Cluj-Napoca', 'Lovitură braț.', 'minor', 'event'),
  (pg_temp.key(43), pg_temp.key(10), pg_temp.key(20), 'accident', now() - interval '2 days',
    'Imobiliara Nord S.R.L.', 'Cluj-Napoca', 'Cădere pe scări.', 'commission', 'event');

insert into public.work_accident_commission_members
  (organization_id, client_id, case_id, user_id, role, sort_order)
values
  (pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(1), 'chair', 0),
  (pg_temp.key(10), pg_temp.key(20), pg_temp.key(41), pg_temp.key(1), 'chair', 0),
  (pg_temp.key(10), pg_temp.key(20), pg_temp.key(42), pg_temp.key(1), 'chair', 0),
  (pg_temp.key(10), pg_temp.key(20), pg_temp.key(43), pg_temp.key(1), 'chair', 0);

insert into public.work_accident_statements
  (id, organization_id, client_id, case_id, employee_id, role, requested_by)
values
  (pg_temp.key(60), pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(31), 'witness', pg_temp.key(2)),
  (pg_temp.key(62), pg_temp.key(10), pg_temp.key(20), pg_temp.key(41), pg_temp.key(31), 'witness', pg_temp.key(2)),
  (pg_temp.key(63), pg_temp.key(10), pg_temp.key(20), pg_temp.key(42), pg_temp.key(30), 'witness', pg_temp.key(2)),
  (pg_temp.key(64), pg_temp.key(10), pg_temp.key(20), pg_temp.key(42), pg_temp.key(31), 'witness', pg_temp.key(2)),
  (pg_temp.key(65), pg_temp.key(10), pg_temp.key(20), pg_temp.key(43), pg_temp.key(30), 'witness', pg_temp.key(2));
insert into public.work_accident_statements
  (id, organization_id, client_id, case_id, employee_id, role, state, requested_by, statement_text, page_count)
values
  (pg_temp.key(61), pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(32), 'witness', 'on_paper',
    pg_temp.key(2), 'Declarație pe hârtie.', 1);
insert into storage.objects (bucket_id, name)
values
  ('work-accident-statements', pg_temp.prefix(60) || '/id-photo'),
  ('work-accident-statements', pg_temp.prefix(62) || '/id-photo');

select pg_temp.act_as(2);
select ok(public.can_file_work_accident_statement(pg_temp.key(60), pg_temp.key(2)),
  'on a minor case, the requester can file their statement');
select ok(not public.can_file_work_accident_statement(pg_temp.key(60), pg_temp.key(3)),
  'on a minor case, another organization member cannot file the statement');
select ok(not public.can_file_work_accident_statement(pg_temp.key(60), pg_temp.key(1)),
  'on a minor case, a commission member who did not request the statement cannot file it');
select ok(public.can_file_work_accident_statement(pg_temp.key(62), pg_temp.key(1)),
  'on a commission case, a commission member can file');
select ok(not public.can_file_work_accident_statement(pg_temp.key(62), pg_temp.key(2)),
  'on a commission case, the requester outside the commission cannot file');

select is((select array_agg(name) from storage.objects where bucket_id = 'work-accident-statements'),
  array[pg_temp.prefix(60) || '/id-photo'],
  'on minor, the requester sees the ID photo of their minor statement and not the commission photo');
select pg_temp.act_as(3);
select is((select count(*) from storage.objects where bucket_id = 'work-accident-statements'), 0::bigint,
  'another organization member cannot read the minor ID photo');
select pg_temp.act_as(1);
select is((select array_agg(name) from storage.objects where bucket_id = 'work-accident-statements'),
  array[pg_temp.prefix(62) || '/id-photo'],
  'a commission member sees the commission ID photo but not the minor statement ID photo requested by someone else');

select pg_temp.act_as(null);
insert into storage.objects (bucket_id, name, metadata)
select 'work-accident-statements', storage_prefix || '/paper-original-0123456789abcdef0123456789abcdef',
  '{"size":8,"mimetype":"application/pdf"}'::jsonb from public.work_accident_statements where id = pg_temp.key(61);
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true),
  set_config('request.headers', json_build_object('x-audit-actor', pg_temp.key(2))::text, true);
select public.publish_statement_paper_original(s.organization_id, s.client_id, s.case_id, s.id,
  pg_temp.key(2), o.id, o.name, repeat('a',64), 8, 'application/pdf')
from public.work_accident_statements s join storage.objects o
  on o.name = s.storage_prefix || '/paper-original-0123456789abcdef0123456789abcdef'
where s.id = pg_temp.key(61);
reset role;
select pg_temp.act_as(null);

select throws_ok(
  $$ insert into public.work_accident_statements
       (organization_id, client_id, case_id, employee_id, role, form)
     values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(30), 'witness', 'minor') $$,
  'WAS01', null, 'a statement cannot be inserted with a pre-set form');

insert into public.signing_sessions (id, account_id, channel, address, code_hash, place, participant_id, verified_at)
values
  (pg_temp.key(70), pg_temp.key(5), 'sms', '+40731000902', 'x', 'portal', pg_temp.key(36), now()),
  (pg_temp.key(71), pg_temp.key(4), 'sms', '+40731000640', 'x', 'portal', pg_temp.key(35), now()),
  (pg_temp.key(72), pg_temp.key(2), 'email', 'minor-filing-2@example.test', 'x', 'app', null, now()),
  (pg_temp.key(73), pg_temp.key(3), 'email', 'minor-filing-3@example.test', 'x', 'app', null, now()),
  (pg_temp.key(74), pg_temp.key(1), 'email', 'minor-filing-1@example.test', 'x', 'app', null, now()),
  (pg_temp.key(75), pg_temp.key(2), 'email', 'minor-filing-2@example.test', 'x', 'app', null, now());

insert into public.signing_session_items (session_id, position, statement_id, statement_party, statement_digest)
values
  (pg_temp.key(70), 0, pg_temp.key(60), 'declarant', repeat('a', 64)),
  (pg_temp.key(70), 1, pg_temp.key(62), 'declarant', repeat('a', 64)),
  (pg_temp.key(70), 2, pg_temp.key(64), 'declarant', repeat('a', 64)),
  (pg_temp.key(71), 0, pg_temp.key(63), 'declarant', repeat('a', 64)),
  (pg_temp.key(71), 1, pg_temp.key(65), 'declarant', repeat('a', 64)),
  (pg_temp.key(72), 0, pg_temp.key(60), 'statement_taker', repeat('b', 64)),
  (pg_temp.key(72), 1, pg_temp.key(61), 'statement_taker', repeat('b', 64)),
  (pg_temp.key(72), 2, pg_temp.key(62), 'commission_member', repeat('b', 64)),
  (pg_temp.key(72), 3, pg_temp.key(65), 'statement_taker', repeat('b', 64)),
  (pg_temp.key(75), 0, pg_temp.key(60), 'commission_member', repeat('b', 64)),
  (pg_temp.key(73), 0, pg_temp.key(60), 'statement_taker', repeat('c', 64)),
  (pg_temp.key(74), 0, pg_temp.key(60), 'commission_member', repeat('d', 64)),
  (pg_temp.key(74), 1, pg_temp.key(62), 'commission_member', repeat('d', 64)),
  (pg_temp.key(74), 2, pg_temp.key(63), 'commission_member', repeat('d', 64)),
  (pg_temp.key(74), 3, pg_temp.key(64), 'commission_member', repeat('d', 64));

create function pg_temp.evidence(statement_n integer, case_n integer, party text, session_n integer,
  signer_n integer, channel text, address text, filename text, attested boolean default true)
returns void language sql as $$
  insert into public.work_accident_statement_signatures
    (organization_id, client_id, case_id, statement_id, party, document, storage_path, printed_data,
     signer_account_id, signer_name, channel, address, code_sent_at, code_verified_at, digest_before,
     digest_after, certificate_serial, signing_session_id, attested_original_path, attested_original_digest)
  values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(case_n), pg_temp.key(statement_n), party,
    case party when 'declarant' then 'statement' else 'typed_copy' end,
    pg_temp.prefix(statement_n) || '/' || filename, '{"text":"Am văzut evenimentul."}', pg_temp.key(signer_n),
    'Semnatar', channel, address, now(), now(), repeat('0', 64), repeat('1', 64), '01', pg_temp.key(session_n),
    case when party <> 'declarant' and attested then pg_temp.prefix(statement_n) || '/attested-original-0a1b2c3d.pdf' end,
    case when party <> 'declarant' and attested then repeat('2', 64) end);
$$;

select lives_ok(
  $$ select pg_temp.evidence(60, 40, 'declarant', 70, 5, 'sms', '+40731000902', 'signed-0a1b2c3d.pdf') $$,
  'declarant signs on a minor case');
select is((select form from public.work_accident_statements where id = pg_temp.key(60)), 'minor',
  'signing on a minor case records form = minor');
select lives_ok(
  $$ select pg_temp.evidence(62, 41, 'declarant', 70, 5, 'sms', '+40731000902', 'signed-0a1b2c3d.pdf') $$,
  'declarant signs on a commission case');
select is((select form from public.work_accident_statements where id = pg_temp.key(62)), 'commission',
  'signing on a commission case records form = commission');

select throws_ok(
  $$ select pg_temp.evidence(60, 40, 'statement_taker', 73, 3, 'email', 'minor-filing-3@example.test', 'typed-copy-0a1b2c3d.pdf') $$,
  'WAS03', null, 'another organization member cannot file a minor statement');
select throws_ok(
  $$ select pg_temp.evidence(60, 40, 'commission_member', 74, 1, 'email', 'minor-filing-1@example.test', 'typed-copy-0a1b2c3d.pdf') $$,
  'WAS03', null, 'a commission member who did not request the minor statement cannot file it');
select throws_ok(
  $$ select pg_temp.evidence(60, 40, 'commission_member', 75, 2, 'email', 'minor-filing-2@example.test', 'typed-copy-0a1b2c3d.pdf') $$,
  'WAS03', null, 'filing on minor requires party statement_taker, not commission_member');
select lives_ok(
  $$ select pg_temp.evidence(60, 40, 'statement_taker', 72, 2, 'email', 'minor-filing-2@example.test', 'typed-copy-0a1b2c3d.pdf') $$,
  'the requester files the minor statement as statement_taker');
select is((select state::text || ' ' || (filed_by = pg_temp.key(2))::text || ' ' ||
    (typed_copy_path = storage_prefix || '/typed-copy-0a1b2c3d.pdf')::text || ' ' ||
    (signed_pdf_path = storage_prefix || '/attested-original-0a1b2c3d.pdf')::text
  from public.work_accident_statements where id = pg_temp.key(60)), 'in_dossier true true true',
  'minor filing settles state, filer, certified copy and attested original');
select lives_ok(
  $$ select pg_temp.evidence(61, 40, 'statement_taker', 72, 2, 'email', 'minor-filing-2@example.test', 'typed-copy-0a1b2c3d.pdf', false) $$,
  'the requester files a paper minor statement as statement_taker');

select throws_ok(
  $$ select pg_temp.evidence(62, 41, 'commission_member', 72, 2, 'email', 'minor-filing-2@example.test', 'typed-copy-0a1b2c3d.pdf') $$,
  'WAS03', null, 'on commission route, the requester outside the commission cannot file');
select lives_ok(
  $$ select pg_temp.evidence(62, 41, 'commission_member', 74, 1, 'email', 'minor-filing-1@example.test', 'typed-copy-0a1b2c3d.pdf') $$,
  'on commission route, a commission member files as commission_member');

select pg_temp.evidence(63, 42, 'declarant', 71, 4, 'sms', '+40731000640', 'signed-0a1b2c3d.pdf');
select pg_temp.evidence(64, 42, 'declarant', 70, 5, 'sms', '+40731000902', 'signed-0a1b2c3d.pdf');
select pg_temp.evidence(65, 43, 'declarant', 71, 4, 'sms', '+40731000640', 'signed-0a1b2c3d.pdf');

update public.work_accident_cases set suggested_route = 'commission' where id = pg_temp.key(42);
select throws_ok(
  $$ select pg_temp.evidence(63, 42, 'commission_member', 74, 1, 'email', 'minor-filing-1@example.test', 'typed-copy-0a1b2c3d.pdf') $$,
  'WAS08', 'statement_form_outdated', 'a statement signed on minor cannot be filed after the case moves to commission');

update public.work_accident_cases set suggested_route = 'minor', route_override = 'itm' where id = pg_temp.key(42);
select ok(public.can_file_work_accident_statement(pg_temp.key(64), pg_temp.key(1)),
  'when overridden to ITM, commission member is the filer');
select ok(not public.can_file_work_accident_statement(pg_temp.key(64), pg_temp.key(2)),
  'when overridden to ITM, the minor requester is no longer the filer');
select throws_ok(
  $$ select pg_temp.evidence(64, 42, 'commission_member', 74, 1, 'email', 'minor-filing-1@example.test', 'typed-copy-0a1b2c3d.pdf') $$,
  'WAS08', 'statement_form_outdated', 'a statement signed on minor cannot be filed after the case is overridden to ITM');

update public.work_accident_cases set suggested_route = 'minor' where id = pg_temp.key(43);
select throws_ok(
  $$ select pg_temp.evidence(65, 43, 'statement_taker', 72, 2, 'email', 'minor-filing-2@example.test', 'typed-copy-0a1b2c3d.pdf') $$,
  'WAS08', 'statement_form_outdated', 'a statement signed on commission cannot be filed after the case moves to minor');

delete from public.organization_members where user_id = pg_temp.key(2);
select ok(not public.can_file_work_accident_statement(pg_temp.key(60), pg_temp.key(2)),
  'a requester who left the organization cannot file on minor');

select * from finish();
rollback;
