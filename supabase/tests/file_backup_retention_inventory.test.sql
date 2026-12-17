begin;
select no_plan();

select ok(not rolcanlogin and not rolbypassrls and not rolsuper and not rolcreaterole
  and not has_schema_privilege(oid, 'private', 'create')
  and not exists (select from pg_auth_members where member = r.oid)
  and not pg_has_role('authenticator', oid, 'member'), 'the reader cannot log in, escalate or serve API requests')
from pg_roles r where rolname = 'file_backup_inventory_reader';

select ok(has_schema_privilege('file_backup_inventory_reader','backup_inventory','usage')
  and not has_schema_privilege('file_backup_inventory_reader','backup_inventory','create')
  and not has_schema_privilege('file_backup_inventory_reader','private','usage'),
  'the inventory login can use only its dedicated entry point outside the private schema');

select is_empty(
  $$ select relname from pg_class where relnamespace in ('public'::regnamespace,'private'::regnamespace,'storage'::regnamespace)
     and relkind in ('r','p','v','m','f') and (
       has_table_privilege('file_backup_inventory_reader',oid,'select,insert,update,delete,truncate,references,trigger,maintain')
       or has_any_column_privilege('file_backup_inventory_reader',oid,'select,insert,update,references')) $$,
  'no direct table or column privileges'
);
select results_eq(
  $$ select oid::regprocedure from pg_proc where (pronamespace = 'backup_inventory'::regnamespace
       or (pronamespace = 'public'::regnamespace and prosecdef))
     and has_function_privilege('file_backup_inventory_reader',oid,'execute') $$,
  $$ select 'backup_inventory.file_backup_retention_inventory(uuid)'::regprocedure $$,
  'only the inventory can elevate the reader, including default grants'
);
select is_empty(
  $$ select rolname from pg_roles where rolname in ('anon','authenticated','service_role','authenticator',
       'file_backup_copier','file_backup_dispatcher','file_backup_reconciler','file_backup_retirement_writer','file_removal_worker','file_backup_monitor')
     and has_function_privilege(oid,'backup_inventory.file_backup_retention_inventory(uuid)','execute') $$,
  'application and worker credentials cannot read the full ledger'
);
select ok(provolatile = 's' and prosecdef and proconfig @> array['search_path=""','TimeZone=UTC'],
  'the definer reads one statement snapshot with an empty search path and UTC timestamps')
from pg_proc where oid = 'backup_inventory.file_backup_retention_inventory(uuid)'::regprocedure;

create function pg_temp.k(n integer) returns uuid language sql immutable as $$
  select ('9b000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid;
$$;
create temp view scan as select * from backup_inventory.file_backup_retention_inventory(pg_temp.k(1));
insert into private.file_backup_snapshots values (pg_temp.k(1),'2026-12-17 11:00:00.123456+02',pg_current_snapshot(),'{}',0);
select is_empty('select * from scan','disabled recording hides even a retained snapshot');
insert into private.file_backup_deployment values (true);
select is_empty('select * from backup_inventory.file_backup_retention_inventory(pg_temp.k(2))','a missing capture yields no header');
select is((select entry from scan), jsonb_build_object('kind','header','snapshotId',pg_temp.k(1),
  'cutoff','2026-12-17T09:00:00.123456+00:00','itemCount',0,'versionCount',0,'retirementCount',0),
  'an empty capture and ledger still have a header');

set local timezone = 'Europe/Bucharest';
select pg_temp.k(3) || '/itm-reports/2026-1/' || pg_temp.k(4) || '-v' as prefix \gset
insert into private.file_backup_versions
  (version_id,organization_id,file_role,source_id,revision,path,sha256,size_bytes,content_type,committed_at)
values
  (pg_temp.k(12),pg_temp.k(3),'itm-report',pg_temp.k(4),2,:'prefix'||'2-1234abcd.pdf',repeat('b',64),102,
    'application/pdf','2026-12-01 11:00:00.123456+02'),
  (pg_temp.k(11),pg_temp.k(3),'itm-report',pg_temp.k(4),1,:'prefix'||'1.pdf',repeat('a',64),101,
    'application/pdf','2026-12-01 10:00:00.123456+02'),
  (pg_temp.k(10),pg_temp.k(5),'invoice','in_Old',1,pg_temp.k(5)||'/old.pdf',repeat('c',64),99,
    'application/pdf','2026-11-01 11:00:00.123456+02');

insert into private.file_backup_snapshot_items
  (snapshot_id,position,kind,organization_id,bucket,file_role,source_id,revision,path,sha256,content_type,
   signature_id,digest_before,version_prefix)
select pg_temp.k(1), n, kind, pg_temp.k(3), 'documents', 'itm-report', pg_temp.k(4), revision, path, digest,
  'application/pdf', signature_id, digest_before, prefix
from (values
  (1,'file',2,:'prefix'||'2-1234abcd.pdf',repeat('b',64),null,null,null),
  (2,'signature',null,null,repeat('b',64),pg_temp.k(6),repeat('a',64),:'prefix'),
  (3,'history',1,null,null,null,null,:'prefix')
) i(n,kind,revision,path,digest,signature_id,digest_before,prefix);
update private.file_backup_snapshots set item_count = 3;

select manifest as claimed from public.claim_file_backup(pg_temp.k(10)) \gset
update private.file_backup_versions set verified_at = '2026-12-02 11:00:00.123457+02'
where version_id <> pg_temp.k(10);
select is_empty('select * from scan','a pending copy outside the snapshot blocks the whole pass');
update private.file_backup_versions set claim_token = null, claim_until = null, verified_at = '2026-11-02 11:00:00.123457+02'
where version_id = pg_temp.k(10);
insert into private.file_backup_retirements (version_id,reason,retired_at)
values (pg_temp.k(10),'deleted','2026-11-03 11:00:00.123458+02');
select is_empty('select * from scan','a verified copy with no marker acknowledgement blocks the whole pass');
select retirement as marker from public.claim_file_backup_retirements() \gset
update private.file_backup_retirements set marker_claim_token = null, marker_verified_at = now();

grant file_backup_inventory_reader to postgres;
set local role file_backup_inventory_reader;
create temp table streamed as select * from backup_inventory.file_backup_retention_inventory('9b000000-0000-4000-8000-000000000001');
reset role;
select results_eq($$ select position, entry from streamed order by position $$, format($$
  select 0::bigint, jsonb_build_object('kind','header','snapshotId',pg_temp.k(1),'cutoff','2026-12-17T09:00:00.123456+00:00',
    'itemCount',3,'versionCount',3,'retirementCount',1)
  union all
  select n, jsonb_build_object('kind','position','position',n,'versionId',id)
  from (values (1,pg_temp.k(12)),(2,null),(3,pg_temp.k(11))) p(n,id)
  union all
  select 4, jsonb_build_object('kind','version','obligation',jsonb_build_object(
    'manifest',%L::jsonb,'verifiedAt','2026-11-02T09:00:00.123457+00:00',
    'retirement',%L::jsonb))
  union all
  select n, jsonb_build_object('kind','version','obligation',public.snapshot_file_obligations(pg_temp.k(1),0,3)->idx->'obligation')
  from (values (5,2),(6,0)) v(n,idx)
  order by 1 $$, :'claimed', :'marker'),
  'positions preserve sheet order and null signatures, then every organization in UUID order with exact claim and marker JSON');

savepoint complete;
update private.file_backup_snapshots set unknown_buckets = '{unclassified}';
select is_empty('select * from scan','an unknown bucket suspends the scan');
rollback to complete;
update private.file_backup_snapshot_items set gap = 'invalid_digest' where position = 2;
select is_empty('select * from scan','signature evidence cannot have a gap');
rollback to complete;
update private.file_backup_snapshot_items set source_id = pg_temp.k(7) where position = 2;
select is_empty('select * from scan','signature evidence must belong to its captured sheet');
rollback to complete;
update private.file_backup_snapshot_items set organization_id = pg_temp.k(5) where position = 3;
select is_empty('select * from scan','another tenant cannot supply a missing history obligation');
rollback to complete;
update private.file_backup_versions set path = :'prefix'||'3-1234abcd.pdf' where version_id = pg_temp.k(11);
select is_empty('select * from scan','a digest-only history slot must resolve to its own revision');
rollback to complete;
delete from private.file_backup_versions where version_id = pg_temp.k(12);
select is_empty('select * from scan','a missing file cannot masquerade as a signature');
rollback to complete;
update private.file_backup_snapshot_items set sha256 = repeat('d',64) where position = 1;
select is_empty('select * from scan','matching identity cannot hide a different digest');
rollback to complete;
update private.file_backup_snapshot_items set position = 4 where position = 3;
select is_empty('select * from scan','a hole with the right row count still blocks the scan');
rollback to complete;
delete from private.file_backup_snapshot_items where position = 2;
select is_empty('select * from scan','a missing signature position cannot reduce the header count');
rollback to complete;

insert into private.file_backup_versions
  (version_id,organization_id,file_role,source_id,revision,path,sha256,size_bytes,content_type,verified_at)
select pg_temp.k(100+n),pg_temp.k(5),'invoice','in_'||n,1,pg_temp.k(5)||'/'||n||'.pdf',repeat('c',64),99,'application/pdf',now()
from generate_series(1,1000) n;
insert into private.file_backup_snapshot_items
  (snapshot_id,position,kind,organization_id,bucket,file_role,source_id,revision,path,content_type)
select pg_temp.k(1),3+row_number() over (order by version_id),'file',organization_id,bucket,file_role,source_id,revision,path,content_type
from private.file_backup_versions where version_id > pg_temp.k(100);
update private.file_backup_snapshots set item_count = 1003;
select ok(count(*) = 2007 and count(distinct position) = 2007 and min(position) = 0 and max(position) = 2006
  and count(*) filter (where entry->>'kind' = 'version') = 1003, 'neither positions nor versions stop at 1,000') from scan;

select * from finish();
rollback;
