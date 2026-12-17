begin;
select plan(28);
set local timezone = 'UTC';

select is_empty(
  $$ select r.rolname, t.relname
     from pg_roles r cross join pg_class t
     where r.rolname in ('anon', 'authenticated', 'service_role')
       and t.oid in ('private.file_backup_deployment'::regclass, 'private.file_backup_versions'::regclass)
       and has_table_privilege(r.oid, t.oid, 'select, insert, update, delete, truncate') $$,
  'no API caller can install the deployment marker or edit the ledger'
);
select is_empty(
  $$ select r.rolname, f.proname
     from pg_roles r cross join pg_proc f
     where r.rolname in ('anon', 'authenticated', 'service_role')
       and f.proname in ('register_signed_file_backup', 'dispatch_file_backups',
                         'claim_file_backup', 'complete_file_backup')
       and has_function_privilege(r.oid, f.oid, 'execute') $$,
  'the signing service and user roles have no registration or worker privileges'
);

create function pg_temp.register(p_revision integer, p_size bigint default 12345, p_digest text default repeat('a', 64))
returns uuid language sql as $$
  select private.register_signed_file_backup(
    '11111111-0000-4000-8000-000000000001', 'itm-report', '77777777-0000-4000-8000-000000000001',
    p_revision, '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/77777777-0000-4000-8000-000000000001-v'
      || p_revision || '-0123abcd.pdf', p_digest, p_size
  );
$$;

select is(pg_temp.register(2), null::uuid, 'the default deployment does not record');
insert into private.file_backup_deployment values (true);
create temp table first_version as select pg_temp.register(2) as id;
select is(pg_temp.register(2), (select id from first_version), 'a second writer reuses the logical version');
select throws_ok($$ select pg_temp.register(2, 12346) $$,
  'P0001', 'file_backup_version_mismatch', 'a competing byte count cannot replace the registered one');
select throws_ok($$ select pg_temp.register(2, 12345, repeat('b', 64)) $$,
  'P0001', 'file_backup_version_mismatch', 'a competing digest cannot replace the registered one');
select isnt(pg_temp.register(3), (select id from first_version), 'a later revision does not displace earlier history');

select is_empty($$ select * from public.dispatch_file_backups(null) $$, 'a missing batch limit dispatches nothing');
select results_eq($$ select version_id from public.dispatch_file_backups(1) $$,
  $$ select id from first_version $$, 'a bounded dispatch picks up the oldest commit');
select results_eq($$ select version_id from public.dispatch_file_backups(1) $$,
  $$ select version_id from private.file_backup_versions where revision = 3 $$,
  'a failed enqueue does not starve the next batch');
update private.file_backup_versions set dispatch_at = now() - interval '1 minute' where revision = 2;
select results_eq($$ select version_id from public.dispatch_file_backups(10) $$,
  $$ select id from first_version $$, 'a lost dispatch becomes eligible again without another write');

select ok(dispatch_at between now() + interval '5 minutes' and clock_timestamp() + interval '5 minutes',
  'recent versions keep their five-minute retry') from private.file_backup_versions where revision = 2;
savepoint backoff;
update private.file_backup_versions set dispatch_at = now(),
  committed_at = now() - case when revision = 2 then interval '30 minutes' else interval '24 hours' end;
select is((select count(*) from public.dispatch_file_backups(10)), 2::bigint,
  'old pending jobs remain eligible for automatic recovery');
select ok(dispatch_at between now() + interval '1 hour' and clock_timestamp() + interval '1 hour',
  'overdue versions back off to hourly') from private.file_backup_versions where revision = 2;
select ok(dispatch_at between now() + interval '6 hours' and clock_timestamp() + interval '6 hours',
  'day-old failures back off to four attempts per day') from private.file_backup_versions where revision = 3;
rollback to backoff;

select is_empty($$ select * from public.claim_file_backup(gen_random_uuid()) $$, 'unknown IDs authorize no copy');
create temp table first_claim as select * from public.claim_file_backup((select id from first_version));
select ok((select status = 'claimed' and claim_token is not null and claim_until > clock_timestamp()
  from first_claim), 'a worker receives a fresh expiring claim');
select is((select organization_id from first_claim), '11111111-0000-4000-8000-000000000001'::uuid,
  'the copier can check the manifest against the ledger owner');
select is((select manifest from first_claim), (
  select jsonb_build_object(
    'versionId', version_id, 'organizationId', '11111111-0000-4000-8000-000000000001',
    'bucket', 'documents', 'fileRole', 'itm-report', 'sourceId', '77777777-0000-4000-8000-000000000001',
    'revision', 2, 'sha256', repeat('a', 64), 'sizeBytes', 12345, 'contentType', 'application/pdf',
    'path', '11111111-0000-4000-8000-000000000001/itm-reports/2026-1/77777777-0000-4000-8000-000000000001-v2-0123abcd.pdf',
    'committedAt', committed_at
  ) from private.file_backup_versions where revision = 2
), 'a claim resolves the exact earlier version from trusted metadata');
select results_eq(
  $$ select status, claim_token, manifest from public.claim_file_backup((select id from first_version)) $$,
  $$ values ('busy', null::uuid, null::jsonb) $$, 'a simultaneous delivery gets neither bytes nor a lease token'
);
update private.file_backup_versions set dispatch_at = now() - interval '1 minute' where revision = 2;
select is_empty($$ select * from public.dispatch_file_backups(10) $$, 'dispatch skips a live claim');
update private.file_backup_versions set claim_until = now() - interval '1 minute' where revision = 2;
select is((select public.complete_file_backup(id, claim_token) from first_version, first_claim), false,
  'even before reassignment an expired worker cannot complete');
set local timezone = 'Europe/Bucharest';
create temp table next_claim as select * from public.claim_file_backup((select id from first_version));
select is((select manifest from next_claim), (select manifest from first_claim),
  'the manifest stays identical after reclaiming in a different time zone');
select isnt((select claim_token from next_claim), (select claim_token from first_claim),
  'the replacement worker fences out its predecessor');
select is((select public.complete_file_backup(id, claim_token) from first_version, first_claim), false,
  'a late completion cannot acknowledge the replacement lease');
select is((select public.complete_file_backup(id, claim_token) from first_version, next_claim), true,
  'the current worker can complete after verifying both writes');
select results_eq(
  $$ select status, claim_token, manifest from public.claim_file_backup((select id from first_version)) $$,
  $$ values ('verified', null::uuid, null::jsonb) $$, 'a duplicate delivery can acknowledge an existing copy'
);
select is_empty($$ select * from public.dispatch_file_backups(10) $$, 'verified work stays out of dispatch');

select * from finish();
rollback;
