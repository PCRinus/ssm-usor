begin;
select plan(14);

select is_empty(
  $$ select rolname from pg_roles where rolname in
       ('anon','authenticated','service_role','file_backup_reconciler','file_backup_monitor','file_removal_worker')
     and (has_function_privilege(oid,'public.claim_file_backup_retirements()','execute')
       or has_function_privilege(oid,'public.complete_file_backup_retirement(uuid,uuid)','execute')) $$,
  'only the copy Worker among application and backup roles can deliver retirements'
);

insert into private.file_backup_versions
  (version_id, organization_id, file_role, source_id, revision, path, sha256, size_bytes, content_type)
select ('22222222-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
  '11111111-0000-4000-8000-000000000001', 'draft-pdf', '33333333-0000-4000-8000-000000000003', n,
  '11111111-0000-4000-8000-000000000001/draft-' || n || '.pdf', repeat('a',64), 100, 'application/pdf'
from generate_series(1,102) n;
insert into private.file_backup_retirements (version_id, reason, retired_at, marker_due_at)
select version_id, case when revision=1 then 'replaced' else 'deleted' end,
  '2026-12-17 11:00:00.123456+02', now() - interval '1 hour'
from private.file_backup_versions where revision <= 101;

select is_empty('select * from public.claim_file_backup_retirements()', 'disabled delivery leases nothing');
insert into private.file_backup_deployment values (true);
set local timezone = 'Europe/Bucharest';
grant file_backup_copier to postgres;
set local role file_backup_copier;
create temp table batch as select * from public.claim_file_backup_retirements();
reset role;
select is((select count(distinct claim_token) from batch),100::bigint,'one bounded call leases each event separately');
select retirement->>'versionId' as id, claim_token as first_token from batch
  where retirement->>'reason'='replaced' \gset
select is((select retirement from batch where claim_token=:'first_token'),
  '{"organizationId":"11111111-0000-4000-8000-000000000001","versionId":"22222222-0000-4000-8000-000000000001",
    "reason":"replaced","retiredAt":"2026-12-17T09:00:00.123456+00:00"}'::jsonb,
  'the unverified draft yields only its first event, with exact UTC microseconds');
select is(public.complete_file_backup_retirement(:'id',gen_random_uuid()),false,'a foreign token fails');
delete from private.file_backup_deployment;
select is(public.complete_file_backup_retirement(:'id',:'first_token'),false,'disabling blocks completion');
insert into private.file_backup_deployment values (true);
update private.file_backup_retirements set marker_due_at=now() - interval '1 minute'
  where marker_claim_token is not null;
select is(public.complete_file_backup_retirement(:'id',:'first_token'),false,'expired token fails');

set local timezone = 'UTC';
create temp table retry as select * from public.claim_file_backup_retirements();
select is((select count(*) from retry where retirement->>'versionId'='22222222-0000-4000-8000-000000000101'),
  1::bigint,'a lost batch response cannot starve the next waiting row');
select is((select count(*) from public.claim_file_backup_retirements()),1::bigint,
  'another run gets only the remaining event');
select is_empty('select * from public.claim_file_backup_retirements()', 'active leases and live files stay out');
select claim_token as second_token from retry where retirement->>'versionId'=:'id' \gset
select is((select retirement from retry where claim_token=:'second_token'),
  (select retirement from batch where claim_token=:'first_token'),'retry preserves the exact event');
select is(public.complete_file_backup_retirement(:'id',:'first_token'),false,'stale lease cannot complete a retry');
set local role file_backup_copier;
select public.complete_file_backup_retirement(:'id',:'second_token') as completed \gset
reset role;
select ok(:'completed' and not public.complete_file_backup_retirement(:'id',:'second_token')
  and not exists (select from private.file_backup_versions where verified_at is not null or claim_token is not null),
  'the writer can acknowledge once without touching copy status');
update private.file_backup_retirements set marker_due_at=now() - interval '1 minute';
select is_empty(format('select * from public.claim_file_backup_retirements() where retirement->>''versionId''=%L', :'id'),
  'a lost completion response does not reopen a verified marker');

select * from finish();
rollback;
