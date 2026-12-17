begin;
select no_plan();

select is_empty(
  $$ select rolname from pg_roles where rolname in
       ('anon','authenticated','service_role','file_backup_copier','file_backup_reconciler') and
       (has_function_privilege(oid,'public.claim_deferred_file_removals()','execute')
        or has_function_privilege(oid,'private.leased_removal(storage.objects)','execute')
        or pg_has_role(oid,'file_removal_worker','member')) $$,
  'no application or backup role can assume or use removal authority');
select is_empty(
  $$ select rolname from pg_roles where rolname = 'file_removal_worker' and
       (rolcanlogin or rolbypassrls or has_schema_privilege(oid,'private','usage')
        or has_table_privilege(oid,'storage.objects','insert, update, truncate')
        or has_table_privilege(oid,'storage.buckets','select, update, insert, delete')
        or has_table_privilege(oid,'private.deferred_file_removals','select, insert, update, delete')
        or has_table_privilege(oid,'private.file_backup_versions','select, insert, update, delete')
        or has_table_privilege(oid,'private.file_backup_retirements','select, insert, update, delete')) $$,
  'no login, bypass, bucket, publication or ledger privileges');
select results_eq(
  $$ select proname::text collate "default" from pg_proc where pronamespace = 'public'::regnamespace
     and prosecdef and has_function_privilege('file_removal_worker',oid,'execute') $$,
  $$ values ('claim_deferred_file_removals') $$, 'the only elevated RPC takes no arguments');

select gen_random_uuid() as org, gen_random_uuid() as source, gen_random_uuid() as doc,
       gen_random_uuid() as object_id, gen_random_uuid() as version \gset
select :'org' || '/' || gen_random_uuid() || '/' || :'doc' || '/1-' || repeat('a',32) || '.pdf' as path \gset

savepoint bounded_batch;
insert into private.file_backup_deployment values (true);
insert into storage.objects (bucket_id,name,version,metadata)
select 'client-files', :'org' || '/' || :'doc' || '/' || gen_random_uuid() || '.pdf',
       gen_random_uuid(), '{"size":12,"mimetype":"application/pdf"}'
from generate_series(1,101);
select private.register_file_backup(:'org','client-file',split_part(split_part(name,'/',3),'.',1),
  1,name,repeat('a',64),12,'application/pdf')
from storage.objects where bucket_id = 'client-files' and name like :'org' || '/%';
update private.file_backup_versions set verified_at = clock_timestamp() where organization_id = :'org';
insert into private.file_backup_retirements (version_id,reason,retired_at,marker_verified_at)
select version_id,'deleted',clock_timestamp(),clock_timestamp()
from private.file_backup_versions where organization_id = :'org';
insert into private.deferred_file_removals (organization_id,bucket,path)
select organization_id,bucket,path from private.file_backup_versions where organization_id = :'org';
select is((select count(distinct claim_token) from public.claim_deferred_file_removals()),
  100::bigint,'one batch leases 100 different keys');
select is((select count(*) from public.claim_deferred_file_removals()),
  1::bigint,'only the remaining key is eligible for the second batch');
rollback to bounded_batch;

set local session_replication_role = replica;
insert into storage.objects (bucket_id,name,id,version,metadata)
values ('documents',:'path',:'object_id',:'version','{"size":12,"mimetype":"application/pdf"}'),
       ('client-files',:'path',gen_random_uuid(),gen_random_uuid(),'{"size":12,"mimetype":"application/pdf"}');
set local session_replication_role = origin;
insert into private.file_backup_deployment values (true);
select private.register_file_backup(:'org',role_name,:'source',1,:'path',repeat('a',64),12,'application/pdf')
from unnest(array['draft-pdf','issued-pdf','client-file']) role_name;
select is(private.removable_document_path(:'org',:'path'),null::text,'deleting before verification holds the source');
savepoint no_operation;
set local storage.allow_delete_query = 'true';
update private.file_backup_versions set verified_at = now() where bucket = 'documents';
insert into private.file_backup_retirements (version_id,reason,retired_at,marker_verified_at)
select version_id,'deleted',now(),now() from private.file_backup_versions where bucket = 'documents';
select is_empty($$delete from storage.objects where bucket_id = 'documents' returning id$$,
  'a direct delete without a Storage operation cannot remove a verified deferred object');
select is((select id from storage.objects where bucket_id = 'documents'), :'object_id'::uuid,
  'the object stays available for the leased worker');
rollback to no_operation;

savepoint mixed_batch;
set local storage.allow_delete_query = 'true';
set local storage.operation = 'storage.object.delete_many';
insert into storage.objects (bucket_id,name,version,metadata)
values ('documents',:'org' || '/unheld.pdf',gen_random_uuid(),'{"size":12,"mimetype":"application/pdf"}');
select results_eq(
  $$delete from storage.objects where bucket_id = 'documents' returning name$$,
  format('select %L::text',:'org' || '/unheld.pdf'),
  'a mixed batch skips deferred drafts before the pending document guard');
select is((select id from storage.objects where bucket_id = 'documents'), :'object_id'::uuid,
  'the original deferred object survives the batch');
rollback to mixed_batch;

insert into storage.objects (bucket_id,name,version,metadata)
values ('client-files',:'org' || '/unregistered.pdf',gen_random_uuid(),'{"size":12,"mimetype":"application/pdf"}');
insert into private.deferred_file_removals (organization_id,bucket,path)
values (:'org','client-files',:'org' || '/orphan.pdf'),
       (:'org','client-files',:'org' || '/unregistered.pdf');
insert into storage.objects (bucket_id,name,version,metadata)
values ('client-files',:'org' || '/neighbor.pdf',gen_random_uuid(),'{"size":12,"mimetype":"application/pdf"}');
select throws_ok(format($$ update storage.objects set name = %L where name like '%%/neighbor.pdf' $$,
  :'org' || '/orphan.pdf'), 'P0001','file_backup_snapshot_path_conflict','a rename cannot populate an unproven request');
select throws_ok(format($$ select private.register_file_backup(%L,'draft-pdf',%L,2,%L,repeat('a',64),12,'application/pdf') $$,
  :'org',:'source',:'path'), 'P0001','file_backup_snapshot_path_conflict','a publisher cannot reuse a reserved key');

update private.file_backup_versions set verified_at = now() where file_role = 'draft-pdf';
insert into private.file_backup_retirements (version_id,reason,retired_at,marker_verified_at)
select version_id,'replaced',now(),now() from private.file_backup_versions where file_role = 'draft-pdf';
select is_empty($$select from public.claim_deferred_file_removals()$$,'another pending version holds the shared key');
select version_id as issued from private.file_backup_versions where file_role = 'issued-pdf' \gset
select claim_token as copy_token from public.claim_file_backup(:'issued') \gset
select is_empty($$select from public.claim_deferred_file_removals()$$,'a copier still needs the file');
select ok(public.complete_file_backup(:'issued',:'copy_token'),'issued copy verifies');
select is_empty($$select from public.claim_deferred_file_removals()$$,'every version needs a retirement');
insert into private.file_backup_retirements (version_id,reason,retired_at) values (:'issued','deleted',now());
select is_empty($$select from public.claim_deferred_file_removals()$$,'retirement without a verified marker is insufficient');
update private.file_backup_retirements set marker_verified_at = now() where version_id = :'issued';

savepoint uncertain;
update private.file_backup_versions set storage_id = null where version_id = :'issued';
select is_empty($$select from public.claim_deferred_file_removals()$$,'a missing publication pin stays unresolved');
update private.file_backup_versions set storage_id = gen_random_uuid() where version_id = :'issued';
select is_empty($$select from public.claim_deferred_file_removals()$$,'a replacement UUID cannot inherit a request');
rollback to uncertain;
update private.file_backup_versions set storage_version = gen_random_uuid() where version_id = :'issued';
select is_empty($$select from public.claim_deferred_file_removals()$$,'same UUID with a different version stays put');
rollback to uncertain;
insert into private.reconciled_file_objects values (:'issued',gen_random_uuid());
select is_empty($$select from public.claim_deferred_file_removals()$$,'a conflicting reconciliation pin blocks cleanup');
rollback to uncertain;
update private.file_backup_versions set sha256 = repeat('b',64) where version_id = :'issued';
select is_empty($$select from public.claim_deferred_file_removals()$$,'one object cannot satisfy conflicting digests');
rollback to uncertain;
set local session_replication_role = replica;
insert into public.document_revisions (organization_id,document_id,revision,pdf_path)
values (:'org',:'doc',1,:'path');
set local session_replication_role = origin;
select is_empty($$select from public.claim_deferred_file_removals()$$,'even a different live revision protects the path');
rollback to uncertain;
delete from private.file_backup_deployment;
select is_empty($$select from public.claim_deferred_file_removals()$$,'no leases without recording');
rollback to uncertain;

grant file_removal_worker to postgres;
set local role file_removal_worker;
create temp table leased as select * from public.claim_deferred_file_removals();
select count(*) as busy from public.claim_deferred_file_removals() \gset
reset role;
select results_eq($$select organization_id,bucket,path,object_id,object_version from leased$$,
  format('select %L::uuid,%L::text,%L::text,%L::uuid,%L::text',:'org','documents',:'path',:'object_id',:'version'),
  'only the exact shared object qualifies despite an outstanding version in another bucket');
select is(:busy,0,'a second worker skips a live claim');

create function pg_temp.visible_objects() returns bigint language plpgsql as $$
declare
  n bigint;
begin
  set local role file_removal_worker;
  select count(*) into n from storage.objects;
  reset role;
  return n;
end;
$$;
set local storage.operation = 'storage.object.delete';
select is(pg_temp.visible_objects(),0::bigint,'no disclosure without the lease');
select set_config('request.headers',jsonb_build_object('x-removal-claim',claim_token,
  'x-removal-object',gen_random_uuid())::text,true) is not null from leased;
select is(pg_temp.visible_objects(),0::bigint,'the wrong object cannot be targeted');
select set_config('request.headers',jsonb_build_object('x-removal-claim',claim_token,
  'x-removal-object',object_id)::text,true) is not null from leased;
select is(pg_temp.visible_objects(),1::bigint,'only the leased row can participate in DELETE RETURNING');
set local storage.operation = 'storage.object.get_authenticated';
select is(pg_temp.visible_objects(),0::bigint,'a lease never permits download');
set local storage.operation = 'storage.object.delete_many';
select is(pg_temp.visible_objects(),0::bigint,'batch removal is forbidden');
set local storage.operation = 'storage.object.delete';
savepoint changed;
delete from private.file_backup_deployment;
select is(pg_temp.visible_objects(),0::bigint,'disabling closes a live lease');
rollback to changed;
update private.file_backup_retirements set marker_verified_at = null where version_id = :'issued';
select is(pg_temp.visible_objects(),0::bigint,'a lost marker closes the lease');
rollback to changed;
update private.file_backup_versions set verified_at = null where version_id = :'issued';
select is(pg_temp.visible_objects(),0::bigint,'a reopened obligation closes the lease');
rollback to changed;
update private.deferred_file_removals set due_at = now() - interval '1 minute';
select is(pg_temp.visible_objects(),0::bigint,'expiry closes the lease');
select isnt((select claim_token from public.claim_deferred_file_removals()),(select claim_token from leased),
  'a lost response permits a fresh lease');
select is(pg_temp.visible_objects(),0::bigint,'a previous token cannot ride a new claim');

select * from finish();
rollback;
