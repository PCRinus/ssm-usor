begin;
select plan(15);

select is_empty(
  $$ select r.rolname, p.proname from pg_roles r cross join pg_proc p
     where r.rolname in ('anon', 'authenticated', 'service_role', 'file_backup_copier', 'file_backup_dispatcher')
       and p.pronamespace = 'private'::regnamespace
       and p.proname in ('delete_archived_client', 'retire_file_backup', 'retire_deleted_signature_files',
                         'defer_file_removal', 'file_backup_source_held')
       and has_function_privilege(r.oid, p.oid, 'execute') $$,
  'application and backup roles cannot bypass the sweep or change retirement decisions'
);
select is_empty(
  $$ select rolname from pg_roles where rolname in
       ('anon', 'authenticated', 'service_role', 'file_backup_copier', 'file_backup_dispatcher')
     and (has_table_privilege(oid, 'private.file_backup_retirements', 'select, insert, update, delete')
       or has_table_privilege(oid, 'private.deferred_file_removals', 'select, insert, update, delete')) $$,
  'the events and removal requests stay private'
);

insert into private.file_backup_deployment values (true);
create temp table versions as
select role_name, private.register_file_backup(
  '11111111-0000-4000-8000-000000000001', role_name, '33333333-0000-4000-8000-000000000003', 1,
  '11111111-0000-4000-8000-000000000001/shared.pdf', repeat('a',64), 100, 'application/pdf'
) as id
from unnest(array['draft-pdf', 'issued-pdf']) role_name;

select organization_id as org, path from private.file_backup_versions limit 1 \gset
select id as draft from versions where role_name = 'draft-pdf' \gset
select id as issued from versions where role_name = 'issued-pdf' \gset

select throws_ok(
  $$ select private.retire_file_backup('22222222-0000-4000-8000-000000000002', id, 'deleted', now())
     from versions where role_name = 'draft-pdf' $$,
  'P0002', 'file_backup_version_not_found', 'a foreign version is indistinguishable from an unknown one'
);
select throws_ok(
  $$ select private.defer_file_removal('22222222-0000-4000-8000-000000000002', bucket, path)
     from private.file_backup_versions limit 1 $$,
  '23514', null, 'a foreign path cannot be queued for removal'
);
select throws_ok(
  $$ select private.retire_file_backup(organization_id, version_id, 'expired', now())
     from private.file_backup_versions limit 1 $$,
  '23514', null, 'only contract reasons are accepted'
);
select clock_timestamp() as replaced_at \gset
select private.retire_file_backup(:'org', :'draft', 'replaced', :'replaced_at');
select private.retire_file_backup(:'org', :'draft', 'replaced', clock_timestamp());
select private.retire_file_backup(:'org', :'draft', 'deleted', clock_timestamp());
select results_eq(
  $$ select version_id, reason, retired_at from private.file_backup_retirements $$,
  format('select %L::uuid, %L::text, %L::timestamptz', :'draft', 'replaced', :'replaced_at'),
  'retries and later deletion cannot reset the retirement window or retire a live role sharing the path'
);

select ok(not private.defer_file_removal(:'org', 'client-files', :'path'), 'another bucket is independent');
select ok(private.defer_file_removal(:'org', 'documents', :'path'), 'an unclaimed version holds the source');
select ok(public.complete_file_backup(:'issued', claim_token), 'the issued role can verify first')
from public.claim_file_backup(:'issued');
select ok(private.defer_file_removal(:'org', 'documents', :'path'), 'one verified role cannot release the retired draft');
select is((select count(*) from private.deferred_file_removals), 1::bigint, 'one removal request per object');
select ok(public.complete_file_backup(:'draft', claim_token), 'the retired draft can still verify')
from public.claim_file_backup(:'draft');
select ok(not private.file_backup_source_held('documents', :'path'), 'all versions must verify to lift the hold');

select private.register_file_backup(:'org', 'invoice', 'in_Restore', 1, :'org' || '/pending.pdf',
  repeat('b', 64), 100, 'application/pdf');
delete from private.file_backup_deployment;
select private.retire_file_backup(:'org', :'issued', 'deleted', now());
select is((select count(*) from private.file_backup_retirements), 1::bigint, 'disabled retirement ignores existing versions');
select private.defer_file_removal(:'org', 'billing-invoices', :'org' || '/pending.pdf');
select is_empty($$ select from private.deferred_file_removals where bucket = 'billing-invoices' $$,
  'restored pending versions cannot start cleanup without the marker');

select * from finish();
rollback;
