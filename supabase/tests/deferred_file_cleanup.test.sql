begin;
select no_plan();

select results_eq(
  $$ select rolname::text collate "default" from pg_roles where rolname in
       ('anon','authenticated','service_role','file_backup_copier','file_backup_reconciler','file_backup_monitor')
       and has_function_privilege(oid,'public.due_deferred_file_removals(integer)','execute') $$,
  $$ values ('service_role') $$, 'only the API can list removals');
select is_empty(
  $$ select from pg_roles r cross join pg_proc p
     where r.rolname in ('anon','authenticated','service_role','file_backup_copier','file_backup_reconciler','file_backup_monitor')
       and p.pronamespace = 'private'::regnamespace and p.proname in ('holds_file','pin_removal_source',
         'guard_queued_key','has_file_reference','removable_source','settle_file_removal')
       and has_function_privilege(r.oid,p.oid,'execute') $$,
  'the checks behind it stay private');
select is_empty(
  $$ select from pg_roles where rolname in ('anon','authenticated','service_role','file_backup_copier',
       'file_backup_reconciler','file_backup_monitor')
     and has_table_privilege(oid,'private.deferred_file_removals','insert, update, delete') $$,
  'no application or backup role can write the queue');

select gen_random_uuid() as org, gen_random_uuid() as source, gen_random_uuid() as doc,
       gen_random_uuid() as object_id, gen_random_uuid() as version \gset
select :'org' || '/' || gen_random_uuid() || '/' || :'doc' || '/1-' || repeat('a',32) || '.pdf' as path \gset
set local storage.allow_delete_query = 'true';
set local storage.operation = 'storage.object.delete_many';

savepoint bounded_batch;
insert into private.file_backup_deployment values (true);
insert into storage.objects (bucket_id,name,version,metadata)
select 'client-files', :'org' || '/' || :'doc' || '/' || gen_random_uuid() || '.pdf',
       gen_random_uuid(), '{"size":12,"mimetype":"application/pdf"}'
from generate_series(1,101);
select count(private.register_file_backup(:'org','client-file',split_part(split_part(name,'/',3),'.',1),
  1,name,repeat('a',64),12,'application/pdf'))
from storage.objects where bucket_id = 'client-files' and name like :'org' || '/%';
update private.file_backup_versions set verified_at = clock_timestamp() where organization_id = :'org';
insert into private.file_backup_retirements (version_id,reason,retired_at,marker_verified_at)
select version_id,'deleted',clock_timestamp(),clock_timestamp()
from private.file_backup_versions where organization_id = :'org';
insert into private.deferred_file_removals (organization_id,bucket,path)
select organization_id,bucket,path from private.file_backup_versions where organization_id = :'org';
set local role service_role;
select is((select count(*) from public.due_deferred_file_removals(7)),7::bigint,'a smaller limit is honoured');
select is((select count(*) from unnest(array[0,-1,null]) n
  cross join lateral public.due_deferred_file_removals(n)),0::bigint,'no limit, no work');
create temp table batch as select * from public.due_deferred_file_removals(1000);
select is((select count(distinct path) from batch),100::bigint,'one call lists at most 100 of 101 keys');
select is((select count(*) from public.due_deferred_file_removals(100) d
  where not exists (select from batch b where b.path = d.path)),1::bigint,
  'the next call reaches the remaining key even when the first 100 failed');
reset role;
delete from storage.objects o using batch b where o.bucket_id = b.bucket and o.name = b.path;
select is((select count(*) from private.deferred_file_removals where removed_at is not null),100::bigint,
  'the deletion itself records every removal');
select is((select count(*) from public.due_deferred_file_removals(1000)),1::bigint,'the next call lists the remaining key');
rollback to bounded_batch;

set local session_replication_role = replica;
insert into storage.objects (bucket_id,name,id,version,metadata)
values ('documents',:'path',:'object_id',:'version','{"size":12,"mimetype":"application/pdf"}'),
       ('client-files',:'path',gen_random_uuid(),gen_random_uuid(),'{"size":12,"mimetype":"application/pdf"}');
set local session_replication_role = origin;
insert into private.file_backup_deployment values (true);
select private.register_file_backup(:'org',role_name,:'source',1,:'path',repeat('a',64),12,'application/pdf')
from unnest(array['draft-pdf','issued-pdf','client-file']) role_name;

create function pg_temp.kept(why text) returns setof text language plpgsql as $$
begin
  return next is_empty('select from public.due_deferred_file_removals(100)', why || ': not listed');
  return next is_empty('delete from storage.objects where bucket_id = ''documents'' returning id', why || ': not deleted');
end;
$$;

savepoint unqueued;
select pg_temp.kept('an unverified source nobody released');
update private.file_backup_versions set verified_at = now() where bucket = 'documents';
select pg_temp.kept('a verified source nobody released');
delete from private.file_backup_deployment;
select isnt_empty($$ delete from storage.objects where bucket_id = 'documents' returning id $$,
  'without recording a verified source is deleted as before');
rollback to unqueued;

select is(private.removable_document_path(:'org',:'path'),null::text,'deleting before verification holds the source');

insert into storage.objects (bucket_id,name,version,metadata)
select 'client-files',:'org' || '/' || name,gen_random_uuid(),'{"size":12,"mimetype":"application/pdf"}'
from unnest(array['unregistered.pdf','neighbor.pdf']) name;
insert into private.deferred_file_removals (organization_id,bucket,path)
values (:'org','client-files',:'org' || '/orphan.pdf'),
       (:'org','client-files',:'org' || '/unregistered.pdf');
select throws_ok(format($$ update storage.objects set name = %L where name like '%%/neighbor.pdf' $$,
  :'org' || '/orphan.pdf'), 'P0001','file_backup_snapshot_path_conflict','a rename cannot reuse a queued key');
select throws_ok(format($$ insert into storage.objects (bucket_id,name) values ('client-files',%L) $$,
  :'org' || '/orphan.pdf'), 'P0001','file_backup_snapshot_path_conflict','nor can a late upload');
select throws_ok(format($$ select private.register_file_backup(%L,'draft-pdf',%L,2,%L,repeat('a',64),12,'application/pdf') $$,
  :'org',:'source',:'path'), 'P0001','file_backup_snapshot_path_conflict','nor a publisher');

update private.file_backup_versions set verified_at = now() where file_role = 'draft-pdf';
insert into private.file_backup_retirements (version_id,reason,retired_at,marker_verified_at)
select version_id,'replaced',now(),now() from private.file_backup_versions where file_role = 'draft-pdf';
select pg_temp.kept('another version of the shared key is unverified');
select version_id as issued from private.file_backup_versions where file_role = 'issued-pdf' \gset
select claim_token as copy_token from public.claim_file_backup(:'issued') \gset
select pg_temp.kept('a copier still needs the file');
select ok(public.complete_file_backup(:'issued',:'copy_token'),'issued copy verifies');
select pg_temp.kept('one version is not retired');
insert into private.file_backup_retirements (version_id,reason,retired_at) values (:'issued','deleted',now());
select pg_temp.kept('one retirement marker is unconfirmed');
update private.file_backup_retirements set marker_verified_at = now() where version_id = :'issued';

select results_eq($$ select bucket, path from public.due_deferred_file_removals(100) $$,
  format('select %L::text, %L::text','documents',:'path'),
  'only the exact shared object qualifies, despite an outstanding version in another bucket');

savepoint eligible;
update private.file_backup_versions set storage_id = null where version_id = :'issued';
select pg_temp.kept('a version without a pinned object');
rollback to eligible;
update private.file_backup_versions set storage_id = gen_random_uuid() where version_id = :'issued';
select pg_temp.kept('a replacement object');
rollback to eligible;
update private.file_backup_versions set storage_version = gen_random_uuid() where version_id = :'issued';
select pg_temp.kept('the same object with other bytes');
rollback to eligible;
insert into private.reconciled_file_objects values (:'issued',gen_random_uuid());
select pg_temp.kept('a conflicting reconciliation pin');
rollback to eligible;
update private.file_backup_versions set sha256 = repeat('b',64) where version_id = :'issued';
select pg_temp.kept('conflicting digests');
rollback to eligible;
update private.file_backup_versions set verified_at = null where version_id = :'issued';
select pg_temp.kept('a reopened obligation');
rollback to eligible;
set local session_replication_role = replica;
insert into public.document_revisions (organization_id,document_id,revision,pdf_path)
values (:'org',:'doc',1,:'path');
set local session_replication_role = origin;
select pg_temp.kept('a live reference from another revision');
rollback to eligible;
delete from private.file_backup_deployment;
select pg_temp.kept('recording turned off after the listing');
rollback to eligible;

set local storage.operation = '';
select is_empty($$ delete from storage.objects where bucket_id = 'documents' returning id $$,
  'SQL alone cannot strand the bytes of an eligible object');
rollback to eligible;

set local storage.operation = 'storage.object.delete';
select isnt_empty($$ delete from storage.objects where bucket_id = 'documents' returning id $$,
  'a single Storage removal works too');
select isnt((select removed_at from private.deferred_file_removals where bucket = 'documents'),null::timestamptz,
  'and leaves the same receipt');
rollback to eligible;

select set_eq(format($$ with removed as (delete from storage.objects where bucket_id in ('documents','client-files')
    and name like %L returning bucket_id, name) select * from removed $$,:'org' || '/%'),
  format('values (%L::text,%L::text),(%L,%L)','documents',:'path','client-files',:'org' || '/neighbor.pdf'),
  'a mixed batch removes the eligible and ordinary files, never the held or unproven ones');
rollback to eligible;

delete from storage.objects where bucket_id = 'documents';
select removed_at as receipt from private.deferred_file_removals where bucket = 'documents' \gset
select results_eq($$ select bucket, path from private.deferred_file_removals where removed_at is not null $$,
  format('select %L::text, %L::text','documents',:'path'), 'a missing or unproven file is never recorded as removed');
select is_empty($$ select from public.due_deferred_file_removals(100) $$, 'nor listed');
delete from storage.objects where bucket_id = 'documents';
select is((select removed_at from private.deferred_file_removals where bucket = 'documents'),:'receipt'::timestamptz,
  'a retry after a lost response changes nothing');
select throws_ok(format($$ update storage.objects set bucket_id = 'documents', name = %L where name like '%%/neighbor.pdf' $$,
  :'path'), 'P0001','file_backup_snapshot_path_conflict','a removed key is never reused by an object');
select throws_ok(format($$ select private.register_file_backup(%L,'draft-pdf',%L,2,%L,repeat('a',64),12,'application/pdf') $$,
  :'org',:'source',:'path'), 'P0001','file_backup_snapshot_path_conflict','nor by a publisher');

select * from finish();
rollback;
