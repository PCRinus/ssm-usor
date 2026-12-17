begin;
select plan(22);

insert into public.organizations (id, name) values ('11111111-0000-4000-8000-000000000001', 'Org A');
insert into public.clients (id, organization_id, legal_name, cui, stage) values
  ('c1c1c1c1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Client One', '1590082', 'client');
insert into public.job_positions (id, organization_id, client_id, name) values
  ('b1b1b1b1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Sudor');
insert into public.employees (id, organization_id, client_id, job_position_id, last_name, first_name, job_title, hired_at) values
  ('e1e1e1e1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'b1b1b1b1-0000-4000-8000-000000000001', 'Popescu', 'Ion', 'Sudor', '2026-01-05');

select is_empty(
  $$ select r.rolname, f.proname from pg_roles r cross join pg_proc f
     where r.rolname in ('anon', 'authenticated', 'file_backup_copier', 'file_backup_dispatcher')
       and f.proname in ('publish_signed_sheet', 'publish_test_sheet', 'start_itm_report_signing', 'replayed_sheet_backup')
       and has_function_privilege(r.oid, f.oid, 'execute') $$,
  'only the service can publish a PDF'
);

create function pg_temp.publish(
  revision integer, seq integer default 1, nonce text default 'abcde123',
  size_bytes bigint default 1000, prior text default null, folder integer default null
) returns table (committed boolean, backup_version_id uuid) language sql as $$
  select committed, backup_version_id from public.publish_signed_sheet(
    ('f1f1f1f1-0000-4000-8000-' || left(md5('sheet-' || seq), 12))::uuid, revision,
    '11111111-0000-4000-8000-000000000001/signed-sheets/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/ssm-'
      || coalesce(folder, seq) || '/v' || revision || '-' || nonce || '.pdf',
    repeat(revision::text, 64), size_bytes, (revision - 1)::smallint,
    coalesce(prior, repeat((revision - 1)::text, 64)), 'e1e1e1e1-0000-4000-8000-000000000001',
    'ssm', seq::smallint, 17::smallint, 2::smallint
  );
$$;

select ok(not has_function_privilege('service_role', 'private.replayed_sheet_backup(uuid,text,uuid,integer,text,text,bigint)', 'execute'),
  'the signing service cannot query the private ledger directly');
set local role service_role;
select throws_ok($$ select * from pg_temp.publish(0) $$, '23514', 'invalid_sheet_version',
  'invalid revisions are not lost races');
select throws_ok($$ select * from public.publish_test_sheet(gen_random_uuid(), 1, 'a', repeat('a',64), 1000) $$,
  '23503', 'missing_sheet_result', 'a new test sheet needs a parent result');
select results_eq($$ select * from pg_temp.publish(1) $$, $$ values (true, null::uuid) $$,
  'disabled creation succeeds without an ID');
select results_eq($$ select * from pg_temp.publish(2) $$, $$ values (true, null::uuid) $$,
  'disabled fill succeeds without an ID');
select throws_ok($$ select * from pg_temp.publish(2, size_bytes => null) $$,
  '23514', 'invalid_signed_file_size', 'a replay needs a size even when recording is disabled');
reset role;
select is_empty($$ select from private.file_backup_versions $$, 'disabled writes leave no work');

insert into private.file_backup_deployment values (true);
select private.capture_file_backup_snapshot('75000000-0000-4000-8000-000000000002');
select results_eq(
  $$ select path, sha256 from private.file_backup_snapshot_items
     where file_role = 'signed-sheet' and kind = 'history' and gap is null $$,
  $$ select replace(storage_path, '/v2-', '/v1-'), repeat('1', 64) from public.signed_sheets $$,
  'a fill preserves the exact earlier PDF and digest for reconciliation'
);
select results_eq($$ select * from pg_temp.publish(2) $$, $$ values (true, null::uuid) $$,
  'a replay cannot register a previously disabled version');
select throws_ok($$ select * from pg_temp.publish(1, 2, folder => 1) $$,
  '23514', 'invalid_signed_file_path', 'a continuation cannot use its predecessor''s folder');
select throws_ok($$ select * from pg_temp.publish(1, 2, size_bytes => 0) $$,
  '23514', 'invalid_signed_file_size', 'a bad size rolls back creation');
select is_empty($$ select from public.signed_sheets where sequence = 2 $$, 'neither rejected candidate was published');

create temp table created as select * from pg_temp.publish(1, 2);
select ok((select committed and backup_version_id is not null from created), 'the new sheet is registered on creation');
select results_eq($$ select * from pg_temp.publish(2, 2, prior => repeat('f', 64)) $$,
  $$ values (false, null::uuid) $$, 'a stale digest loses the fill');
select throws_ok($$ select * from pg_temp.publish(2, 2, size_bytes => null) $$,
  '23514', 'invalid_signed_file_size', 'an invalid registration rolls back the fill');
select is((select version from public.signed_sheets where sequence = 2), 1, 'the current PDF did not move');

create temp table filled as select * from pg_temp.publish(2, 2, size_bytes => 1111);
select throws_ok($$ select * from pg_temp.publish(1, 2, size_bytes => 9007199254740992) $$,
  '23514', 'invalid_signed_file_size', 'a delayed replay rejects unsafe byte counts');
select results_eq($$ select * from pg_temp.publish(1, 2) $$, $$ select * from created $$,
  'a lost response to creation returns the original ID after a fill');
select throws_ok($$ select * from pg_temp.publish(2, 2, size_bytes => 999) $$,
  'P0001', 'file_backup_version_mismatch', 'a conflicting replay cannot change the byte count');
select results_eq(
  $$ select revision, sha256, size_bytes, path from private.file_backup_versions
     where file_role = 'signed-sheet' and source_id = ('f1f1f1f1-0000-4000-8000-' || left(md5('sheet-2'), 12))::uuid::text order by revision $$,
  $$ select 1, repeat('1', 64), 1000::bigint, replace(storage_path, '/v2-', '/v1-') from public.signed_sheets where sequence = 2
     union all select version, digest, 1111::bigint, storage_path from public.signed_sheets where sequence = 2 $$,
  'both committed paths and digests survive the rewrite'
);
select set_eq($$ select * from public.dispatch_file_backups(10) $$,
  $$ select backup_version_id from created union all select backup_version_id from filled $$,
  'lost enqueues leave both versions due and no other work');

select * from finish();
rollback;
