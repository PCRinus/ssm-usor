begin;
select plan(8);

select ok(has_function_privilege('file_backup_dispatcher','public.dispatch_file_backups(integer)','execute')
  and not has_function_privilege('file_backup_dispatcher','public.claim_file_backup(uuid)','execute')
  and not has_function_privilege('file_backup_dispatcher','public.complete_file_backup(uuid,uuid)','execute')
  and not has_table_privilege('file_backup_dispatcher','storage.objects','select'),
  'dispatch cannot read or acknowledge files');
select ok(has_function_privilege('file_backup_copier','public.claim_file_backup(uuid)','execute')
  and has_function_privilege('file_backup_copier','public.complete_file_backup(uuid,uuid)','execute')
  and not has_function_privilege('file_backup_copier','public.dispatch_file_backups(integer)','execute')
  and not has_table_privilege('file_backup_copier','storage.objects','insert, update, delete, truncate'),
  'the copier can claim and complete but cannot dispatch or modify the source');
select is_empty(
  $$ select rolname from pg_roles where rolname in ('file_backup_copier','file_backup_dispatcher')
     and (rolcanlogin or rolbypassrls or has_table_privilege(oid,'private.file_backup_versions','select, update')
       or has_table_privilege(oid,'public.signed_sheets','select')) $$,
  'worker roles have no login, bypass or direct ledger or sheet access'
);

insert into private.file_backup_deployment values (true);
insert into private.file_backup_versions
  (organization_id, file_role, source_id, revision, path, sha256, size_bytes, content_type)
select '11111111-0000-4000-8000-000000000001', 'signed-sheet', '77777777-0000-4000-8000-000000000001',
  revision, '11111111-0000-4000-8000-000000000001/sheet-' || revision || '.pdf', repeat('a',64), 100, 'application/pdf'
from generate_series(1,2) revision;
insert into storage.objects (bucket_id, name)
select b, path from private.file_backup_versions cross join unnest(array['documents','client-files']) b;

grant file_backup_copier to postgres;
set local role file_backup_copier;
select count(*) as unleased from storage.objects \gset
reset role;
select is(:unleased, 0, 'unclaimed versions grant no read access');

select version_id as id from private.file_backup_versions where revision=1 \gset
set local role file_backup_copier;
select claim_token as token from public.claim_file_backup(:'id') \gset
select count(*) as visible, min(name) as path, min(bucket_id) as bucket from storage.objects \gset
reset role;
select is(:visible, 1, 'only a single object is visible during the lease');
select is(:'bucket' || '/' || :'path', 'documents/11111111-0000-4000-8000-000000000001/sheet-1.pdf',
  'the lease permits the exact source bucket and path');

delete from private.file_backup_deployment;
set local role file_backup_copier;
select count(*) as disabled from storage.objects \gset
reset role;
select is(:disabled, 0, 'disabling recording closes access even during a lease');
insert into private.file_backup_deployment values (true);
update private.file_backup_versions set claim_until=now() - interval '1 minute' where claim_token=:'token';
set local role file_backup_copier;
select count(*) as expired from storage.objects \gset
reset role;
select is(:expired, 0, 'an expired lease cannot read the source');

select * from finish();
rollback;
