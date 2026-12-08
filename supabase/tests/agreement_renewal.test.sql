begin;
select plan(17);

create function pg_temp.key(n integer) returns uuid language sql immutable as $$
  select ('a2e00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;

insert into auth.users (id, email, raw_app_meta_data)
select pg_temp.key(n), 'agreement-renewal-' || n || '@example.test', '{"provider":"email"}'
from generate_series(1, 3) n;
insert into public.organizations (id, name) values (pg_temp.key(10), 'Siguranța Muncii Consult');
insert into public.organization_members (user_id, organization_id, role)
values (pg_temp.key(1), pg_temp.key(10), 'owner');
insert into public.clients (id, organization_id, legal_name, cui, stage)
values (pg_temp.key(20), pg_temp.key(10), 'Rapid Livrări S.R.L.', '1590082', 'client');
insert into public.employees (id, organization_id, client_id, first_name, last_name, job_title, hired_at)
values (pg_temp.key(30), pg_temp.key(10), pg_temp.key(20), 'Andrei', 'Mihăilescu', 'Șofer', '2023-03-15');
insert into public.client_participants (id, organization_id, client_id, kind, employee_id, user_id, full_name)
values (pg_temp.key(35), pg_temp.key(10), pg_temp.key(20), 'employee', pg_temp.key(30), pg_temp.key(2), null),
  (pg_temp.key(36), pg_temp.key(10), pg_temp.key(20), 'client_administrator', null, pg_temp.key(3), 'Ioana Pătrașcu');
insert into public.client_files (id, organization_id, client_id, name, original_file_name, mime_type, size_bytes, sha256)
values (pg_temp.key(40), pg_temp.key(10), pg_temp.key(20), 'Act adițional', 'act-aditional.pdf',
  'application/pdf', 1000, repeat('a', 64));

insert into public.employee_signing_agreements
  (employee_id, organization_id, client_id, state, signed_at, client_file_id, marked_by)
values (pg_temp.key(30), pg_temp.key(10), pg_temp.key(20), 'signed_on_paper', '2025-05-02 09:00+00',
  pg_temp.key(40), pg_temp.key(1));

create function pg_temp.sign(party text, session_n integer, file text, version smallint default 2)
returns void language plpgsql as $$
declare
  v_account uuid := pg_temp.key(case party when 'employee' then 2 else 3 end);
  v_participant uuid := pg_temp.key(case party when 'employee' then 35 else 36 end);
begin
  insert into public.signing_sessions (id, account_id, channel, address, code_hash, place, participant_id, verified_at)
  values (pg_temp.key(session_n), v_account, 'sms', '+4073100' || session_n, 'x', 'portal', v_participant, now())
  on conflict (id) do nothing;
  insert into public.signing_session_items (session_id, position, agreement_employee_id, agreement_party)
  values (pg_temp.key(session_n), 0, pg_temp.key(30), party)
  on conflict do nothing;
  insert into public.agreement_signatures
    (organization_id, client_id, employee_id, party, text_version, signer_account_id, signer_name, channel,
     address, code_sent_at, code_verified_at, digest_before, digest_after, certificate_serial,
     signing_session_id, storage_path)
  values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(30), party, version, v_account, 'Semnatar', 'sms',
    '+4073100' || session_n, now(), now(), repeat('0', 64), repeat('1', 64), '01', pg_temp.key(session_n),
    pg_temp.key(10) || '/signing-agreements/' || pg_temp.key(20) || '/' || pg_temp.key(30) || '/' || file);
end;
$$;

create function pg_temp.in_force() returns text language sql stable as $$
  select state || ' v' || text_version || ' ' || coalesce(signed_at::date::text, '-') || ' '
    || (client_file_id is not null)::text || ' ' || (marked_by is not null)::text
  from public.employee_signing_agreements where employee_id = pg_temp.key(30);
$$;

select throws_ok($$ select pg_temp.sign('employer', 50, 'v2-early.pdf') $$, 'SIG10', null,
  'nothing awaits the employer before the employee signs the new text');
select lives_ok($$ select pg_temp.sign('employee', 51, 'v1-a1.pdf') $$,
  'the employee signs the new text over a paper agreement on the old one');
select is(pg_temp.in_force(), 'signed_on_paper v1 2025-05-02 true true',
  'the paper agreement stays in force, its date, scan and recorder kept');
select is((select text_version || ' ' || (storage_path like '%/v1-a1.pdf')
  from public.employee_signing_agreement_renewals where employee_id = pg_temp.key(30)), '2 true',
  'the new text waits as a renewal');
select throws_ok($$ select pg_temp.sign('employee', 52, 'v1-a2.pdf') $$, 'SIG10', null,
  'the employee signs the renewal once');

select throws_ok(
  $$ insert into public.agreement_signatures
       (organization_id, client_id, employee_id, party, text_version, signer_account_id, signer_name, channel,
        address, code_sent_at, code_verified_at, digest_before, digest_after, certificate_serial,
        signing_session_id, storage_path)
     select organization_id, client_id, employee_id, party, text_version, signer_account_id, signer_name, channel,
        address, code_sent_at, code_verified_at, digest_before, digest_after, certificate_serial,
        signing_session_id, storage_path
     from public.agreement_signatures where employee_id = pg_temp.key(30) $$,
  'SIG10', null, 'a signature on a file already signed is refused');

select lives_ok($$ select pg_temp.sign('employer', 53, 'v2-b1.pdf') $$,
  'the client administrator countersigns the renewal');
select is(pg_temp.in_force(), 'signed_electronically v2 ' || current_date || ' false false',
  'the new text is in force once both parties signed it');
select is((select storage_path like '%/v2-b1.pdf' and employee_signed_at is not null
  from public.employee_signing_agreements where employee_id = pg_temp.key(30)), true,
  'with the file both signed');
select is((select state || ' v' || text_version || ' ' || signed_at::date || ' ' || (client_file_id = pg_temp.key(40))::text
    || ' ' || (marked_by = pg_temp.key(1))::text
  from public.employee_signing_agreement_versions where employee_id = pg_temp.key(30)),
  'signed_on_paper v1 2025-05-02 true true', 'the paper agreement it replaced is kept in history');
select is((select count(*) from public.employee_signing_agreement_renewals), 0::bigint,
  'the renewal is spent');
select throws_ok($$ select pg_temp.sign('employer', 54, 'v2-b2.pdf') $$, 'SIG10', null,
  'the renewal is countersigned once');

update public.employee_signing_agreements
set state = 'signed_on_paper', text_version = 1, signed_at = '2025-05-02 09:00+00', storage_path = null,
  employee_signed_at = null, employer_signed_at = null
where employee_id = pg_temp.key(30);
select lives_ok($$ select pg_temp.sign('employee', 55, 'v1-c1.pdf') $$,
  'a later renewal is signed in a file of its own, the same text signed again');
update public.employee_signing_agreements
set state = 'withdrawn', withdrawn_at = now() where employee_id = pg_temp.key(30);
select is((select count(*) from public.employee_signing_agreement_renewals), 0::bigint,
  'withdrawing the agreement gives the pending renewal up');
select throws_ok($$ select pg_temp.sign('employer', 56, 'v2-c2.pdf') $$, 'SIG10', null,
  'nothing is left for the employer to countersign');

update public.employee_signing_agreements
set state = 'signed_on_paper', withdrawn_at = null, signed_at = now(), client_file_id = pg_temp.key(40),
  marked_by = pg_temp.key(1)
where employee_id = pg_temp.key(30);
select pg_temp.sign('employee', 57, 'v1-d1.pdf');
update public.employee_signing_agreements set text_version = 2 where employee_id = pg_temp.key(30);
select is((select count(*) from public.employee_signing_agreement_renewals), 0::bigint,
  'recording the new text on paper gives the pending renewal up');
select is(pg_temp.in_force(), 'signed_on_paper v2 ' || current_date || ' true true',
  'and leaves the paper record as the member made it');

select * from finish();
rollback;
