begin;
select plan(43);

create function pg_temp.key(n integer) returns uuid language sql immutable as $$
  select ('a2e00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;

insert into auth.users (id, email, raw_app_meta_data)
select pg_temp.key(n), 'agreement-backup-' || n || '@example.test', '{"provider":"email"}'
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

insert into public.signing_sessions (id, account_id, channel, address, code_hash, place, participant_id, verified_at)
select pg_temp.key(n), pg_temp.key(2 + n % 2), 'sms', '+4073100' || n, 'x', 'portal',
  pg_temp.key(35 + n % 2), case when n <> 56 then now() end
from generate_series(50, 56) n;
insert into public.signing_session_items (session_id, position, agreement_employee_id, agreement_party, agreement_digest)
select pg_temp.key(n), 0, pg_temp.key(30), case when n % 2 = 0 then 'employee' else 'employer' end,
  repeat(case when n = 53 then 'c' else 'a' end, 64)
from generate_series(50, 56) n;

create function pg_temp.candidate(n integer) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'organization_id', pg_temp.key(10), 'client_id', pg_temp.key(20), 'employee_id', pg_temp.key(30),
    'party', case when n % 2 = 0 then 'employee' else 'employer' end,
    'text_version', case when n in (52, 53) then 2 else 1 end,
    'signer_account_id', pg_temp.key(2 + n % 2), 'signer_name', 'Semnatar',
    'channel', 'sms', 'address', '+4073100' || n, 'signed_at', now(), 'certificate_serial', '01',
    'digest_before', repeat('0', 64), 'digest_after', repeat(substr('abcdef0', n - 49, 1), 64),
    'signing_session_id', pg_temp.key(n),
    'storage_path', format('%s/signing-agreements/%s/%s/v%s-000000%s.pdf',
      pg_temp.key(10), pg_temp.key(20), pg_temp.key(30), 1 + n % 2, n)
  );
$$;

create function pg_temp.sign(n integer, changes jsonb default '{}', bytes bigint default 1234)
returns table (committed boolean, backup_version_id uuid) language sql as $$
  select * from public.finalize_agreement_signature(pg_temp.candidate(n) || changes, bytes);
$$;

select is_empty(
  $$ select rolname from pg_roles where rolname in
       ('anon', 'authenticated', 'file_backup_copier', 'file_backup_dispatcher')
     and has_function_privilege(oid, 'public.finalize_agreement_signature(jsonb,bigint)', 'execute') $$,
  'ordinary accounts and backup workers cannot finalize signatures'
);
select ok(not has_table_privilege('service_role', 'public.agreement_signatures', 'insert'),
  'the service cannot bypass publication with a direct insert');

savepoint disabled;
set local role service_role;
select throws_ok($$ select * from pg_temp.sign(50, '{}', null) $$,
  '23514', 'invalid_signed_file_size', 'disabled recording still requires a size');
select results_eq($$ select * from pg_temp.sign(50) $$, $$ values (true, null::uuid) $$,
  'the first signature commits without an ID when disabled');
select results_eq($$ select * from pg_temp.sign(50) $$, $$ values (true, null::uuid) $$,
  'the disabled replay returns no ID');
select throws_ok($$ select * from pg_temp.sign(50, '{}', null) $$,
  '23514', 'invalid_signed_file_size', 'a disabled replay still requires a size');
select throws_ok($$ select * from pg_temp.sign(50, '{}', 0) $$,
  '23514', 'invalid_signed_file_size', 'an empty replay is refused');
select throws_ok($$ select * from pg_temp.sign(50, '{}', 9007199254740992) $$,
  '23514', 'invalid_signed_file_size', 'an unsafe size is refused on replay');
reset role;
select is_empty($$ select from private.file_backup_versions $$, 'disabled signing creates no work');
insert into private.file_backup_deployment values (true);
select throws_ok($$ select * from pg_temp.sign(50) $$,
  'PT500', 'file_backup_version_mismatch', 'a replay after activation cannot register a missing file');
select is_empty($$ select from private.file_backup_versions $$, 'the missing entry stays missing');
rollback to disabled;

insert into private.file_backup_deployment values (true);
savepoint archived;
update public.clients set archived_at = now() where id = pg_temp.key(20);
select throws_ok($$ select * from pg_temp.sign(50) $$,
  'CLA01', null, 'archiving between upload and publication blocks a new signature');
rollback to archived;
set local role service_role;
select throws_ok($$ select * from pg_temp.sign(56) $$,
  'SIG09', 'session_mismatch', 'the evidence trigger still rejects an unverified session');
select throws_ok($$ select * from pg_temp.sign(50, jsonb_build_object('signer_account_id', pg_temp.key(3))) $$,
  'SIG10', 'agreement_signer_not_party', 'the administrator cannot sign for the employee');
select throws_ok($$ select * from pg_temp.sign(50, jsonb_build_object('storage_path', pg_temp.candidate(51)->>'storage_path')) $$,
  '23514', 'invalid_signed_file_path', 'the file revision follows the party');
select throws_ok($$ select * from pg_temp.sign(50, jsonb_build_object('storage_path',
  replace(pg_temp.candidate(50)->>'storage_path', pg_temp.key(30)::text, pg_temp.key(31)::text))) $$,
  '23514', 'invalid_signed_file_path', 'an adjacent employee folder is refused');
select throws_ok($$ select * from pg_temp.sign(50, '{"digest_after":"invalid"}') $$,
  '23514', 'invalid_signed_file_digest', 'an invalid digest is refused');
select throws_ok($$ select * from pg_temp.sign(50, '{"digest_before":null}') $$,
  '23514', 'invalid_signed_file_digest', 'the input digest is required');
select throws_ok($$ select * from pg_temp.sign(50, '{"digest_after":null}') $$,
  '23514', 'invalid_signed_file_digest', 'the signed digest is required');
reset role;
select is_empty($$ select from public.employee_signing_agreements $$, 'rejections leave no generated agreement');
select is_empty($$ select from private.file_backup_versions $$, 'rejections leave no work');

alter table private.file_backup_versions add constraint refuse_registration check (false);
select throws_ok($$ select * from pg_temp.sign(50) $$, '23514', null, 'registration can fail after settlement');
select is_empty($$ select from public.employee_signing_agreements $$, 'registration failure rolls back settlement');
select is_empty($$ select from public.agreement_signatures $$, 'registration failure rolls back evidence');
alter table private.file_backup_versions drop constraint refuse_registration;

set local role service_role;
create temp table published as select 50 as n, * from pg_temp.sign(50);
select throws_ok($$ select * from pg_temp.sign(54) $$, 'SIG10', 'agreement_not_awaiting',
  'a competing employee session cannot sign twice');
insert into published select 51, * from pg_temp.sign(51);
insert into published select 52, * from pg_temp.sign(52);
select throws_ok($$ select * from pg_temp.sign(55, '{"text_version":2}') $$,
  'SIG10', 'agreement_not_awaiting', 'an employer session for the old PDF cannot settle the renewal');
reset role;

alter table private.file_backup_versions add constraint refuse_registration check (false) not valid;
select throws_ok($$ select * from pg_temp.sign(53) $$, '23514', null, 'registration can fail at countersignature');
select is((select storage_path from public.employee_signing_agreement_renewals), pg_temp.candidate(52)->>'storage_path',
  'the failed countersignature leaves the renewal awaiting the employer');
select is((select storage_path from public.employee_signing_agreements), pg_temp.candidate(51)->>'storage_path',
  'the original stays in force');
select is_empty($$ select from public.employee_signing_agreement_versions $$, 'the original is not yet superseded');
alter table private.file_backup_versions drop constraint refuse_registration;

set local role service_role;
insert into published select 53, * from pg_temp.sign(53);
reset role;

select is((select count(distinct backup_version_id) from published where committed), 4::bigint,
  'both signatures on both texts have distinct version IDs');
select is((select count(*) from published p
  join public.agreement_signatures s on s.signing_session_id = pg_temp.key(p.n)
  join private.file_backup_versions v on v.version_id = p.backup_version_id
  where v.organization_id = s.organization_id and v.file_role = 'signing-agreement'
    and v.source_id = s.id::text and v.revision = case s.party when 'employee' then 1 else 2 end
    and v.path = s.storage_path and v.sha256 = s.digest_after and v.size_bytes = 1234
    and v.content_type = 'application/pdf' and v.bucket = 'documents'), 4::bigint,
  'each obligation identifies the exact committed signature and bytes');
select is((select storage_path from public.employee_signing_agreements), pg_temp.candidate(53)->>'storage_path',
  'the countersigned renewal is in force');
select is((select storage_path from public.employee_signing_agreement_versions), pg_temp.candidate(51)->>'storage_path',
  'the original survives renewal');
select results_eq(
  $$ select n, r.* from published cross join lateral pg_temp.sign(n) r order by n $$,
  $$ select * from published order by n $$, 'replays after renewal return the original IDs');
select throws_ok($$ select * from pg_temp.sign(50, jsonb_build_object('digest_after', repeat('e',64))) $$,
  'PT500', 'agreement_signature_mismatch', 'changed bytes never authorize deleting a committed path');
select throws_ok($$ select * from pg_temp.sign(50, jsonb_build_object('employee_id', pg_temp.key(31))) $$,
  'PT500', 'agreement_signature_mismatch', 'a wrong employee never authorizes deleting a committed path');
select throws_ok($$ select * from pg_temp.sign(51, jsonb_build_object('signing_session_id', pg_temp.key(55))) $$,
  'PT500', 'agreement_signature_mismatch', 'a different session cannot claim a committed path');
select throws_ok($$ select * from pg_temp.sign(50, jsonb_build_object('storage_path', pg_temp.candidate(54)->>'storage_path')) $$,
  'SIG10', 'agreement_not_awaiting', 'a replay cannot move to another path');
select throws_ok($$ select * from pg_temp.sign(50, '{}', 2000) $$,
  'PT500', 'file_backup_version_mismatch', 'a changed size cannot authorize deleting a registered PDF');
update private.file_backup_versions set size_bytes = 1235 where version_id = (select backup_version_id from published where n = 52);
select throws_ok($$ select * from pg_temp.sign(52) $$,
  'PT500', 'file_backup_version_mismatch', 'a conflicting ledger entry fails closed');
select is((select count(*) from private.file_backup_versions), 4::bigint, 'retries and refusals create no duplicates');

update public.clients set archived_at = now() where id = pg_temp.key(20);
select results_eq($$ select * from pg_temp.sign(53) $$, $$ select committed, backup_version_id from published where n = 53 $$,
  'archiving does not invalidate a committed replay');
select * from finish();
rollback;
