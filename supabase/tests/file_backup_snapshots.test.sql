begin;
select no_plan();

create function pg_temp.k(n integer) returns uuid language sql immutable as $$
  select ('9b000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;

select is_empty(
  $$ select rolname from pg_roles where rolname in
       ('anon','authenticated','service_role','file_backup_copier','file_backup_dispatcher') and (
       has_function_privilege(oid, 'private.capture_file_backup_snapshot(uuid)', 'execute')
       or has_function_privilege(oid, 'private.file_backup_snapshot_page(uuid,bigint,integer)', 'execute')
       or has_table_privilege(oid, 'private.file_backup_snapshots', 'select,insert,update,delete,truncate')
       or has_table_privilege(oid, 'private.file_backup_snapshot_items', 'select,insert,update,delete,truncate')) $$,
  'application and worker credentials cannot scan or change the inventory'
);

-- Synthetic source rows include broken relationships a writer would reject.
set local session_replication_role = replica;
insert into public.client_documents (id, organization_id, client_id, type_key, title, document_group, work_accident_case_id)
values (pg_temp.k(10), pg_temp.k(1), pg_temp.k(2), 'decision_training', 'Decizie', 'documentation_set', null),
       (pg_temp.k(11), pg_temp.k(1), pg_temp.k(2), 'accident_dossier', 'Dosar', 'other', pg_temp.k(3));

create function pg_temp.doc(d integer, n integer, ext text) returns text language sql as $$
  select pg_temp.k(1) || '/' || pg_temp.k(2) || '/' || pg_temp.k(d) || '/' || n || '-' || repeat('a',32) || '.' || ext;
$$;
insert into public.document_revisions (id, organization_id, document_id, revision, status, issued_at, superseded_at,
  docx_path, docx_sha256, pdf_path, pdf_sha256, draft_save, draft_sha256)
values
  (pg_temp.k(20), pg_temp.k(1), pg_temp.k(10), 1, 'superseded', now(), now(),
   pg_temp.doc(10,1,'docx'), repeat('a',64), pg_temp.doc(10,1,'pdf'), repeat('b',64), 5, null),
  (pg_temp.k(21), pg_temp.k(1), pg_temp.k(10), 2, 'issued', now(), null,
   pg_temp.doc(10,2,'docx'), repeat('c',64), null, null, 2, null),
  (pg_temp.k(22), pg_temp.k(1), pg_temp.k(10), 3, 'draft', null, null,
   pg_temp.doc(10,3,'docx'), null, null, null, 7, repeat('d',64)),
  (pg_temp.k(23), pg_temp.k(1), pg_temp.k(11), 1, 'issued', now(), null,
   null, null, pg_temp.doc(11,1,'pdf'), repeat('e',64), 2, null),
  (pg_temp.k(24), pg_temp.k(1), pg_temp.k(11), 2, 'draft', null, null,
   null, null, pg_temp.doc(11,2,'pdf'), null, 4, repeat('f',64));
insert into public.document_signed_copies (revision_id, organization_id, document_id, storage_path, sha256, source)
select pg_temp.k(19+n), pg_temp.k(1), pg_temp.k(10), pg_temp.doc(10,n,'signed.pdf'), repeat('b',64), 'client'
from generate_series(1,2) n;
insert into public.document_signed_copy_counts values (pg_temp.k(20), 3), (pg_temp.k(23), 2);

insert into public.client_evacuation_plans (id,organization_id,client_id,workplace_id,scene,pdf_path,version,pdf_sha256)
select pg_temp.k(n), pg_temp.k(1), pg_temp.k(2), pg_temp.k(4),
  '{"version":1,"meta":{"levelTitle":"Etaj","paperFormat":"A4"},"postingPoints":[]}',
  pg_temp.k(1) || '/' || pg_temp.k(2) || '/evacuation-plans/' || pg_temp.k(4) || '/' || pg_temp.k(n)
    || '/' || gen_random_uuid() || '.pdf', 6, case when n=30 then repeat('c',64) end
from generate_series(30,31) n;

insert into public.client_files (id,organization_id,client_id,name,original_file_name,mime_type,size_bytes,sha256,ready_at,import_id)
select pg_temp.k(n), pg_temp.k(1), pg_temp.k(2), 'Fișă', 'Fisa.jpg', 'image/jpeg', 123, repeat('b',64),
  case when n < 42 then now() end, case when n % 2 = 1 then pg_temp.k(5) end
from generate_series(40,43) n;
insert into public.work_accident_evidence_files (id,organization_id,client_id,case_id,original_file_name,explanation,
  mime_type,size_bytes,sha256,ready_at,replaces_id)
select pg_temp.k(n), pg_temp.k(1), pg_temp.k(2), pg_temp.k(3), 'Scena.png', 'Locul accidentului', 'image/png',
  150, repeat('c',64), case when n < 46 then now() end, case when n=45 then pg_temp.k(44) end
from generate_series(44,46) n;

insert into public.billing_invoices (stripe_invoice_id, organization_id, stripe_account, kind, amount_cents, currency,
  issued_at, oblio_series, oblio_number, oblio_link, pdf_path)
select invoice, pg_temp.k(1), 'acct_Test', 'invoice', 100, 'eur', now(), 'SSM', invoice, 'https://example.test/1',
  case when invoice <> 'in_Missing' then pg_temp.k(1) || '/' || invoice || '-' || gen_random_uuid() || '.pdf' end
from unnest(array['in_Missing','in_Stored']) invoice;

insert into public.employee_signing_agreement_renewals
  (organization_id,client_id,employee_id,text_version,storage_path,employee_signed_at)
values (pg_temp.k(1),pg_temp.k(2),pg_temp.k(6),2,
  pg_temp.k(1) || '/signing-agreements/' || pg_temp.k(2) || '/' || pg_temp.k(6) || '/v1-1234ffff.pdf',now());
insert into public.agreement_signatures (id,organization_id,client_id,employee_id,party,signer_account_id,signer_name,
  channel,address,code_sent_at,code_verified_at,digest_before,digest_after,certificate_serial,signing_session_id,storage_path)
select pg_temp.k(50+n), pg_temp.k(1), pg_temp.k(2), pg_temp.k(6), party, pg_temp.k(7), 'Ion', 'email',
  'test@example.test', now(), now(), repeat('a',64), repeat('b',64), '01', gen_random_uuid(),
  pg_temp.k(1) || '/signing-agreements/' || pg_temp.k(2) || '/' || pg_temp.k(6) || '/v' || version || '-1234567' || n || '.pdf'
from (values (1,'employee',1),(2,'employer',2),(3,'employee',2)) f(n,party,version);

create function pg_temp.statement_file(n int, name text) returns text language sql as $$
  select pg_temp.k(1) || '/' || pg_temp.k(2) || '/work-accidents/' || pg_temp.k(3) || '/statements/' || pg_temp.k(n) || '/' || name;
$$;
insert into public.work_accident_statements (id,organization_id,client_id,case_id,employee_id,role,state,
  signed_at,filed_at,signed_pdf_path,typed_copy_path,id_photo_path,voided_at,void_reason)
values (pg_temp.k(60),pg_temp.k(1),pg_temp.k(2),pg_temp.k(3),pg_temp.k(6),'witness','voided',now(),now(),
  pg_temp.statement_file(60,'attested-original-11223344.pdf'), pg_temp.statement_file(60,'typed-copy-11223344.pdf'),
  pg_temp.statement_file(60,'id-photo'), now(), 'Corectare');
insert into public.work_accident_statements (id,organization_id,client_id,case_id,employee_id,role,state,signed_at,signed_pdf_path)
values (pg_temp.k(62),pg_temp.k(1),pg_temp.k(2),pg_temp.k(3),pg_temp.k(6),'witness','signed',now(),
  pg_temp.statement_file(62,'signed-12345678.pdf'));
insert into public.work_accident_statement_signatures (organization_id,client_id,case_id,statement_id,party,document,
  storage_path,printed_data,signer_account_id,signer_name,channel,address,code_sent_at,code_verified_at,digest_before,
  digest_after,certificate_serial,signing_session_id,attested_original_path,attested_original_digest)
select pg_temp.k(1),pg_temp.k(2),pg_temp.k(3),pg_temp.k(60),party,doc,pg_temp.statement_file(60,name),'{}',
  pg_temp.k(7),'Ion','email','test@example.test',now(),now(),repeat('0',64),repeat(digit,64),'01',gen_random_uuid(),
  case when doc = 'typed_copy' then pg_temp.statement_file(60,'attested-original-11223344.pdf') end,
  case when doc = 'typed_copy' then repeat('3',64) end
from (values ('declarant','statement','signed-12345678.pdf','1'),
  ('commission_member','typed_copy','typed-copy-11223344.pdf','2')) f(party,doc,name,digit);
insert into public.work_accident_statements (id,organization_id,client_id,case_id,employee_id,role,state,
  paper_received_at,paper_original_path,paper_sha256)
values (pg_temp.k(61),pg_temp.k(1),pg_temp.k(2),pg_temp.k(3),pg_temp.k(6),'witness','on_paper',
  now(),pg_temp.statement_file(61,'paper-original-' || repeat('a',32)),repeat('4',64));

create function pg_temp.prefix(n int) returns text language sql as $$
  select pg_temp.k(1) || '/signed-sheets/' || pg_temp.k(2) || '/' || pg_temp.k(6) || '/ssm-' || n || '/v';
$$;
insert into public.signed_sheets (id,organization_id,client_id,employee_id,domain,sequence,storage_path,digest,version,row_capacity)
select pg_temp.k(70+n),pg_temp.k(1),pg_temp.k(2),pg_temp.k(6),'ssm',n,pg_temp.prefix(n) || rev || '-12345678.pdf',
  repeat('d',64),rev,17 from (values (1,4),(2,3)) t(n,rev);
insert into audit.events (action,table_name,row_id,organization_id,details,source)
values ('insert','signed_sheets',pg_temp.k(71),pg_temp.k(1),jsonb_build_object(
  'version',jsonb_build_array(null,1),'storage_path',jsonb_build_array(null,pg_temp.prefix(1) || '1-11223344.pdf')),'api'),
  ('update','signed_sheets',pg_temp.k(71),pg_temp.k(1),jsonb_build_object(
  'version',jsonb_build_array(2,3),'storage_path',jsonb_build_array(null,pg_temp.prefix(1) || '3-87654321.pdf'),
  'digest',jsonb_build_array(repeat('b',64),repeat('c',64))),'api');
insert into public.signed_sheet_rows (signed_sheet_id,client_id,training_record_id,row_key,voided_at)
values (pg_temp.k(71),pg_temp.k(2),pg_temp.k(73),'p1',now()), (pg_temp.k(72),pg_temp.k(2),pg_temp.k(73),'p1',null);
insert into public.training_signatures (id,organization_id,client_id,training_record_id,slot,request_id,method,
  signer_account_id,signer_name,channel,address,code_sent_at,code_verified_at,digest_before,digest_after,
  certificate_serial,signing_session_id,voided_at,void_reason)
select pg_temp.k(n),pg_temp.k(1),pg_temp.k(2),pg_temp.k(rec),'trainee',gen_random_uuid(),'electronic',
  pg_temp.k(7),'Ion','email','test@example.test',now(),now(),repeat('a',64),repeat('b',64),'01',gen_random_uuid(),
  case when n=74 then now() end, case when n=74 then 'Corectare' end
from (values (74,73),(75,73),(76,77)) f(n,rec);

insert into public.test_sheets (id,organization_id,client_id,employee_id,test_result_id,storage_path,digest,version)
values (pg_temp.k(80),pg_temp.k(1),pg_temp.k(2),pg_temp.k(6),pg_temp.k(81),
  pg_temp.k(1) || '/test-sheets/' || pg_temp.k(2) || '/' || pg_temp.k(6) || '/' || pg_temp.k(81) || '/v3-12345678.pdf',
  repeat('c',64),3);
insert into public.test_sheet_signatures (organization_id,client_id,test_sheet_id,slot,request_id,method,signer_account_id,
  signer_name,channel,address,code_sent_at,code_verified_at,digest_before,digest_after,certificate_serial,signing_session_id)
values (pg_temp.k(1),pg_temp.k(2),pg_temp.k(80),'trainee',gen_random_uuid(),'electronic',pg_temp.k(7),'Ion',
  'email','test@example.test',now(),now(),repeat('a',64),repeat('b',64),'01',gen_random_uuid());
insert into public.itm_report_signings (id,organization_id,itm_report_id,year,half,round,storage_path,digest,version,voided_at,void_reason)
values (pg_temp.k(90),pg_temp.k(1),pg_temp.k(91),2026,1,1,
  pg_temp.k(1) || '/itm-reports/2026-1/' || pg_temp.k(90) || '-v3-12345678.pdf',repeat('c',64),3,now(),'restarted');
insert into public.itm_report_signings (id,organization_id,itm_report_id,year,half,round,storage_path,digest)
values (pg_temp.k(92),pg_temp.k(1),pg_temp.k(91),2026,1,2,
  pg_temp.k(1) || '/itm-reports/2026-1/' || pg_temp.k(92) || '-v1.pdf',repeat('c',64));
insert into public.itm_report_signatures (organization_id,itm_report_signing_id,slot,request_id,signer_account_id,
  signer_name,channel,address,code_sent_at,code_verified_at,digest_before,digest_after,certificate_serial,signing_session_id)
values (pg_temp.k(1),pg_temp.k(90),'head_of_service',gen_random_uuid(),pg_temp.k(7),'Ion',
  'email','test@example.test',now(),now(),repeat('a',64),repeat('b',64),'01',gen_random_uuid()),
  (pg_temp.k(1),pg_temp.k(90),'legal_representative',gen_random_uuid(),pg_temp.k(7),'Ion',
  'email','test@example.test',now(),now(),repeat('b',64),repeat('c',64),'02',gen_random_uuid());

insert into storage.buckets (id,name) values ('unclassified','unclassified');
insert into storage.objects (bucket_id,name) values ('unclassified','new'), ('documents',pg_temp.prefix(1) || '2-deadbeef.pdf'),
  ('work-accident-statements',pg_temp.statement_file(60,'id-photo')), ('imports','temporary'),
  ('import-copies','improvement'), ('document-templates','template');
set local session_replication_role = origin;

select is(private.capture_file_backup_snapshot(pg_temp.k(100)), null::uuid, 'no scan while disabled');
select is_empty($$select from private.file_backup_snapshots$$, 'disabled leaves no run');
insert into private.file_backup_deployment values (true);
select is(private.capture_file_backup_snapshot(pg_temp.k(100)), pg_temp.k(100), 'capture with an empty ledger');
create temp view snapshot as select * from private.file_backup_snapshot_page(pg_temp.k(100),0,1000);
select is_empty($$select from private.file_backup_versions$$, 'capture registers nothing');
select is((select unknown_buckets from private.file_backup_snapshots), array['unclassified'], 'review only the new bucket');
select is_empty($$select from snapshot where bucket = 'unclassified' or path like '%id-photo%' or path like '%deadbeef%'$$,
  'an object listing cannot authorize reads');
grant file_backup_copier to postgres;
set local role file_backup_copier;
select count(*) as visible from storage.objects where bucket_id = 'unclassified' \gset
reset role;
select is(:visible,0,'review does not give the copier access');
select results_eq($$select source_id, file_role, revision from snapshot where gap is null and kind = 'file' order by 1,2$$,
  $$select pg_temp.k(n)::text, role, rev from (values
    (20,'issued-pdf',1),(20,'issued-word',1),(20,'signed-copy',3),(21,'issued-word',1),(22,'draft-word',7),
    (23,'issued-pdf',1),(24,'draft-pdf',4),(30,'evacuation-plan',6),(40,'client-file',1),(41,'client-file',1),
    (44,'accident-evidence',1),(45,'accident-evidence',1),(51,'signing-agreement',1),(52,'signing-agreement',2),
    (60,'attested-original',1),(60,'signed',1),(60,'typed-copy',1),(61,'paper-original',1),
    (71,'signed-sheet',4),(72,'signed-sheet',3),(80,'test-sheet',3),(90,'itm-report',3),(92,'itm-report',1)) f(n,role,rev)
    union all select 'in_Stored','invoice',1 order by 1,2$$,
  'all permanent file identities, including superseded revisions, received copies and completed imports only');
select results_eq($$select file_role, sha256 from snapshot where bucket = 'work-accident-statements' and gap is null order by 1$$,
  $$values ('attested-original',repeat('3',64)),('paper-original',repeat('4',64)),
    ('signed',repeat('1',64)),('typed-copy',repeat('2',64))$$, 'filing and voiding preserve each original');
select results_eq($$select distinct size_bytes,content_type from snapshot where file_role = 'client-file'$$,
  $$values (123::bigint,'image/jpeg')$$, 'retain byte counts and media types where known');
select results_eq($$select file_role,gap from snapshot where gap is not null order by 1,2$$,
  $$values ('evacuation-plan','invalid_digest'),('invoice','missing_reference'),('signed','missing_reference'),
    ('signed-copy','missing_revision'),
    ('signed-sheet','unresolved_sheet'),('signing-agreement','invalid_reference'),
    ('signing-agreement','missing_signature')$$,
  'missing counters, missing files, unbound evidence and inconsistent metadata stay visible');
select results_eq($$select source_id,version_prefix from snapshot where kind='signature'
    and digest_before=repeat('a',64) and sha256=repeat('b',64) and gap is null order by 1$$,
  $$values (pg_temp.k(71)::text,pg_temp.prefix(1)), (pg_temp.k(72)::text,pg_temp.prefix(2)),
    (pg_temp.k(80)::text,pg_temp.k(1) || '/test-sheets/' || pg_temp.k(2) || '/' || pg_temp.k(6) || '/' || pg_temp.k(81) || '/v'),
    (pg_temp.k(90)::text,pg_temp.k(1) || '/itm-reports/2026-1/' || pg_temp.k(90) || '-v')$$,
  'equal before and after pairs remain scoped to their sheets and ITM rounds');
select is((select source_id from snapshot where signature_id=pg_temp.k(74)),pg_temp.k(71)::text,
  'a correction does not move the voided signature to the continuation');
select is((select path from snapshot where kind='history' and path is not null and sha256 is null),pg_temp.prefix(1) || '1-11223344.pdf',
  'a committed historical path survives even without a remaining digest');
select is((select count(*) from snapshot),(select item_count from private.file_backup_snapshots),'the header counts all evidence');
select is((select count(*) from snapshot where kind='history' and path is null),7::bigint,
  'every earlier revision without a path still awaits evidence');
select is_empty($$select from snapshot where kind='history' and version_prefix is null$$,
  'even unresolved versions have a constrained owner prefix');

insert into public.organizations (id,name) values (pg_temp.k(8),'Another organization');
insert into public.billing_invoices (stripe_invoice_id, organization_id, stripe_account, kind, amount_cents, currency,
  issued_at, oblio_series, oblio_number, oblio_link, pdf_path)
select 'in_A' || n, pg_temp.k(8), 'acct_Test', 'invoice', 100, 'eur', now(), 'SSM', n, 'https://example.test/2',
  pg_temp.k(8) || '/in_A' || n || '-' || gen_random_uuid() || '.pdf' from generate_series(1,1001) n;
select is(private.capture_file_backup_snapshot(pg_temp.k(101)),pg_temp.k(101),'capture more than one page');
create temp table first_page as select * from private.file_backup_snapshot_page(pg_temp.k(101),0,10000);
select is((select max(position) from first_page),1000::bigint,'the first page is capped at 1000');
delete from public.billing_invoices where organization_id = pg_temp.k(8);
select is(private.capture_file_backup_snapshot(pg_temp.k(101)),pg_temp.k(101),'retry the same run after deletion');
select results_eq($$select * from private.file_backup_snapshot_page(pg_temp.k(101),0,1000)$$,
  $$select * from first_page order by position$$,'replaying a page returns the same positions and files');
select results_eq(
  $$select source_id from (select * from first_page union all
    select * from private.file_backup_snapshot_page(pg_temp.k(101),1000,1000)) p
    where organization_id = pg_temp.k(8) order by 1$$,
  $$select 'in_A' || n from generate_series(1,1001) n order by 1$$,'resume sees every deleted file exactly once');
select is(private.capture_file_backup_snapshot(pg_temp.k(102)),pg_temp.k(102),'start a fresh run');
select is_empty($$select from private.file_backup_snapshot_page(pg_temp.k(102),0,1000)
  where organization_id = pg_temp.k(8)$$,'a fresh snapshot observes the deletion');

savepoint reconciliation;

select is_empty(
  $$ select r.rolname from pg_roles r where r.rolname in
       ('anon','authenticated','service_role','file_backup_copier','file_backup_dispatcher') and (
       has_table_privilege(r.oid, 'private.reconciled_file_objects', 'select,insert,update,delete,truncate')
       or exists (select from pg_proc p where p.pronamespace = 'private'::regnamespace
         and p.proname in ('register_snapshot_file','lock_snapshot_file','lock_snapshot_document',
           'lock_snapshot_statement','keep_reconciled_file','lock_sheet_signatures','pin_snapshot_file',
           'register_snapshot_sheet') and has_function_privilege(r.oid,p.oid,'execute'))) $$,
  'only the owner can reconcile files or change the object bindings'
);

set local session_replication_role = replica;
insert into public.organizations (id,name) values (pg_temp.k(1),'Atelier');
insert into public.clients (id,organization_id,legal_name,cui,stage)
values (pg_temp.k(2),pg_temp.k(1),'Atelier','1590082','client');
insert into public.work_accident_cases
  (id,organization_id,client_id,kind,occurred_at,outside_company_name,outside_address,description,suggested_route,start)
values (pg_temp.k(3),pg_temp.k(1),pg_temp.k(2),'accident',now(),'Atelier','Cluj','Cădere','commission','event');
insert into public.client_workplaces (id,organization_id,client_id,name,kind)
values (pg_temp.k(4),pg_temp.k(1),pg_temp.k(2),'Atelier','fixed_space');

create temp table measured as
select position, file_role, source_id, bucket, path, gen_random_uuid() as object_id,
  coalesce(size_bytes, 85) as bytes, coalesce(content_type,'image/png') as mime, coalesce(sha256, repeat('5',64)) as digest
from snapshot where kind = 'file' and gap is null;
insert into storage.objects (id,bucket_id,name,metadata)
select object_id,bucket,path,jsonb_build_object('size',bytes,'mimetype',mime) from measured;
set local session_replication_role = origin;

create function pg_temp.register(n integer, role_name text) returns uuid language sql as $$
  select private.register_snapshot_file(pg_temp.k(100),position,object_id,bytes,mime,digest) from measured
  where file_role = role_name and source_id = coalesce(pg_temp.k(n)::text,'in_Stored');
$$;
select throws_ok($$ select private.register_snapshot_file(pg_temp.k(100),0,null,null,null,null) $$,
  'P0001','file_backup_snapshot_item_missing','missing positions cannot create work');
select throws_ok(format('select private.register_snapshot_file(pg_temp.k(100),%s,null,null,null,null)',position),
  'P0001','file_backup_snapshot_unresolved','refuse ' || coalesce(gap,kind))
from snapshot where gap is not null or kind <> 'file' or file_role in ('signed-sheet','test-sheet','itm-report');

select throws_ok(format('select private.register_snapshot_file(pg_temp.k(100),%s,%L,%L,%L,%L)',
    position,oid_arg,size_arg,mime_arg,digest_arg),'P0001',err,description)
from measured cross join lateral (values
  (null::uuid,bytes,mime,digest,'file_backup_snapshot_measurement_mismatch','missing ID'),
  (object_id,null,mime,digest,'file_backup_snapshot_measurement_mismatch','missing length'),
  (object_id,bytes,null,digest,'file_backup_snapshot_measurement_mismatch','missing type'),
  (object_id,bytes,mime,null,'file_backup_snapshot_measurement_mismatch','missing digest'),
  (object_id,0,mime,digest,'file_backup_snapshot_measurement_mismatch','empty file'),
  (object_id,9007199254740992,mime,digest,'file_backup_snapshot_measurement_mismatch','unsafe length'),
  (object_id,bytes,mime,repeat('A',64),'file_backup_snapshot_measurement_mismatch','invalid hash'),
  (object_id,bytes,mime,repeat('d',64),'file_backup_snapshot_measurement_mismatch','changed hash'),
  (object_id,bytes,'image/png',digest,'file_backup_snapshot_measurement_mismatch','changed type'),
  (object_id,bytes+1,mime,digest,'file_backup_snapshot_measurement_mismatch','changed length'),
  (gen_random_uuid(),bytes,mime,digest,'file_backup_snapshot_object_mismatch','wrong Storage ID')
) t(oid_arg,size_arg,mime_arg,digest_arg,err,description)
where source_id = pg_temp.k(40)::text;

savepoint substitutions;
update storage.objects set bucket_id = 'documents' where name = (select path from measured where file_role='invoice');
select throws_ok($$ select pg_temp.register(null,'invoice') $$,
  'P0001','file_backup_snapshot_object_mismatch','same key in another bucket');
update storage.objects set name = name || '.old' where name = pg_temp.doc(10,3,'docx');
select throws_ok($$ select pg_temp.register(22,'draft-word') $$,
  'P0001','file_backup_snapshot_object_mismatch','same object at another path');
update storage.objects set metadata = metadata || '{"size":86}' where bucket_id = 'client-files';
select throws_ok($$ select pg_temp.register(41,'client-file') $$,
  'P0001','file_backup_snapshot_object_mismatch','Storage length must agree with the confirmed copy');
update storage.objects set metadata = metadata || '{"mimetype":"application/pdf"}'
where name = (select path from measured where file_role = 'paper-original');
select throws_ok($$ select pg_temp.register(61,'paper-original') $$,
  'P0001','file_backup_snapshot_object_mismatch','Storage must confirm even an initially unknown type');
update storage.objects set archived_at = now() where name = pg_temp.doc(10,1,'pdf');
select throws_ok($$ select pg_temp.register(20,'issued-pdf') $$,
  'P0001','file_backup_snapshot_object_mismatch','an archived Storage object is no longer the current file');
update storage.objects set is_delete_marker = true where name = pg_temp.doc(10,2,'docx');
select throws_ok($$ select pg_temp.register(21,'issued-word') $$,
  'P0001','file_backup_snapshot_object_mismatch','a delete marker cannot stand in for the file');
rollback to substitutions;

savepoint changed;
set local session_replication_role = replica;
update public.document_revisions set draft_save = draft_save + 1 where id = pg_temp.k(22);
update public.document_signed_copy_counts set attachments = attachments + 1;
update public.client_evacuation_plans set version = version + 1;
update public.client_files set ready_at = null where id = pg_temp.k(40);
delete from public.agreement_signatures where id = pg_temp.k(51);
update public.work_accident_cases set deleting_at = now();
set local session_replication_role = origin;
select throws_ok(format('select pg_temp.register(%s,%L)',n,role_name),'P0001','file_backup_snapshot_stale',why)
from (values (22,'draft-word','later save at the same path'),(20,'signed-copy','replacement attachment'),
  (30,'evacuation-plan','later plan'),(40,'client-file','unpublished reservation'),
  (51,'signing-agreement','removed evidence'),
  (44,'accident-evidence','prepared case evidence'),(24,'draft-pdf','prepared case dossier'),
  (61,'paper-original','prepared case statement')) t(n,role_name,why);
select is_empty($$select from private.file_backup_versions$$,'all refusals leave an empty ledger');
rollback to changed;

savepoint reused;
select private.register_file_backup(pg_temp.k(1),'client-file',pg_temp.k(48)::text,1,path,digest,bytes,mime)
from measured where source_id = pg_temp.k(40)::text;
select throws_ok($$ select pg_temp.register(40,'client-file') $$,
  'P0001','file_backup_snapshot_path_conflict','another identity holds this key');
select is((select count(*) from private.file_backup_versions),1::bigint,'the conflicting registration rolls back');
rollback to reused;

savepoint deferred;
insert into private.deferred_file_removals (organization_id,bucket,path)
select pg_temp.k(1),bucket,path from measured where source_id = pg_temp.k(40)::text;
select throws_ok($$ select pg_temp.register(40,'client-file') $$,
  'P0001','file_backup_snapshot_path_conflict','a deferred removal keeps a path out of circulation');
rollback to deferred;

savepoint sheets;
create temp table pdfs as
select s.source_id, s.file_role, s.position, s.revision, coalesce(m.object_id, gen_random_uuid()) as object_id,
  coalesce(s.path, s.version_prefix || s.revision || case when s.file_role = 'itm-report' and s.revision = 1
    then '.pdf' else '-abcddcba.pdf' end) as path,
  coalesce(s.sha256, repeat(case s.revision when 1 then 'a' else 'b' end,64)) as sha256
from snapshot s left join measured m using (position)
where s.file_role in ('signed-sheet','test-sheet','itm-report') and s.kind <> 'signature';
insert into storage.objects (id,bucket_id,name,metadata)
select object_id,'documents',path,'{"size":85,"mimetype":"application/pdf"}' from pdfs
where position not in (select position from measured);

create function pg_temp.resolved(n int) returns jsonb language sql as $$
  select jsonb_build_object('ok',true,'organization_id',pg_temp.k(1),'snapshot_id',pg_temp.k(100),
    'file_role',p.file_role,'source_id',p.source_id,
    'versions',jsonb_agg(jsonb_build_object('position',p.position,'revision',p.revision,'object_id',p.object_id,
      'path',p.path,'size_bytes',85,'content_type','application/pdf','bucket','documents','sha256',p.sha256)
      order by p.revision desc),
    'signatures',coalesce((
      select jsonb_agg(jsonb_build_object('position',s.position,'signature_id',s.signature_id,
        'before_position',a.position,'after_position',b.position) order by b.revision desc)
      from snapshot s join pdfs a on a.source_id = s.source_id and a.sha256 = s.digest_before
      join pdfs b on b.source_id = s.source_id and b.revision = a.revision + 1 and b.sha256 = s.sha256
      where s.source_id = p.source_id and s.kind = 'signature'
    ),'[]'))
  from pdfs p where p.source_id = pg_temp.k(n)::text group by p.file_role,p.source_id;
$$;

savepoint access;
grant file_backup_reconciler to postgres;
select ok(pg_has_role('authenticator','file_backup_reconciler','member') and not exists (
  select from pg_roles where rolname = 'file_backup_reconciler' and (
    rolcanlogin or rolbypassrls or has_schema_privilege(oid,'private','usage')
    or has_table_privilege(oid,'storage.objects','insert,update,delete,truncate')
    or has_table_privilege(oid,'public.signed_sheets','select')
    or exists (select from pg_class c where c.relnamespace = 'private'::regnamespace and c.relkind = 'r'
      and has_table_privilege(pg_roles.oid,c.oid,'select,insert,update,delete,truncate'))
  )), 'the authenticator can assume the role without giving it direct data or write grants');
create temp view endpoints as
  select oid, proname from pg_proc where pronamespace = 'public'::regnamespace and proname in (
    'capture_file_backup_snapshot','file_backup_snapshot_page','snapshot_sheet_paths','snapshot_object_metadata',
    'register_snapshot_file','register_snapshot_sheet','snapshot_file_obligations','synthetic_file_obligation');
select results_eq($$select proname from pg_proc where pronamespace = 'public'::regnamespace and prosecdef
    and has_function_privilege('file_backup_reconciler',oid,'execute') order by 1$$,
  $$select proname from endpoints order by 1$$,'only reconciliation RPCs can run with owner privileges');
select is_empty($$select r.rolname, e.proname from pg_roles r cross join endpoints e
  where r.rolname in ('anon','authenticated','service_role','file_backup_copier','file_backup_dispatcher',
    'file_backup_retirement_writer','file_backup_inventory_reader','file_backup_monitor','file_removal_worker')
    and (pg_has_role(r.oid,'file_backup_reconciler','member') or has_function_privilege(r.oid,e.oid,'execute'))$$,
  'API and other backup roles cannot assume the role or use any reconciliation RPC');

select pg_temp.k(100) as run, pg_temp.prefix(1) as prefix, pg_temp.resolved(71) as proof,
  position, object_id, bucket, path, bytes, mime, digest from measured where file_role = 'invoice' \gset
insert into storage.objects (bucket_id,name)
select 'documents', :'prefix' || suffix from unnest(array[
  '1-deadbeef.pdf','3-deadbeef.pdf','4-deadbeef.pdf','5-deadbeef.pdf','2-abcdef00.pdf.tmp',
  '02-deadbeef.pdf','2-DEADBEEF.pdf','2-deadbeef.pdf/other','2-deadbeefxpdf'
]) suffix;
insert into storage.objects (bucket_id,name)
select 'client-files',storage_path from public.client_files where ready_at is null
union all select 'client-files', :'path'
union all select 'documents', replace(path,'1.pdf','1-abcdef00.pdf') from pdfs where file_role='itm-report' and revision=1;
update storage.objects set archived_at = now() where name = pg_temp.doc(10,1,'pdf');
update storage.objects set is_delete_marker = true where name = pg_temp.doc(10,2,'docx');
set local role file_backup_reconciler;
set local storage.operation = 'storage.object.get_authenticated';
select array_agg(bucket_id || '/' || name order by bucket_id,name) as visible from storage.objects \gset
select public.snapshot_sheet_paths(:'run', :'prefix', null) as listing,
  public.snapshot_object_metadata(:'run', :'bucket', :'path') as metadata,
  public.capture_file_backup_snapshot(:'run') as header,
  public.file_backup_snapshot_page(:'run',0,1000) as page \gset
set local storage.operation = 'storage.object.sign';
select count(*) as signable from storage.objects \gset
reset role;
select is(:signable,0,'no signed links that would outlive the recording marker');
select is(:'visible'::text[], array(
  select bucket || '/' || path from (
    select bucket,path from measured where path not in (pg_temp.doc(10,1,'pdf'),pg_temp.doc(10,2,'docx'))
    union select 'documents',path from pdfs
    union select 'documents', :'prefix' || '2-deadbeef.pdf'
  ) allowed order by bucket,path
), 'downloads include exact published files and candidates only for unresolved slots');
select is(:'metadata'::jsonb, jsonb_build_object('object_id',:'object_id'::uuid,'bucket',:'bucket'::text,
  'path',:'path'::text,'size_bytes',:bytes,'content_type',:'mime'::text),'exact live Storage metadata');
select is(:'header'::jsonb, (select to_jsonb(s) - 'visibility' - 'last_used_at' from private.file_backup_snapshots s where id = :'run'),
  'capture replays the original header');
select is(:'page'::jsonb,(select jsonb_agg(s order by position) from snapshot s),'all evidence in position order');
select is(:'listing'::jsonb,jsonb_build_object('paths',array(
  select name from storage.objects where name = :'prefix' || '2-deadbeef.pdf'
    or name in (select path from pdfs where source_id = pg_temp.k(71)::text) order by name
), 'next',null),'listing includes the same candidates as downloads and ends with null');
select is(public.snapshot_sheet_paths(:'run',prefix,null), null::jsonb,'reject arbitrary or incomplete prefixes')
from unnest(array['',pg_temp.k(1)::text,pg_temp.prefix(999),:'prefix' || '2',replace(:'prefix','ssm','%')]) prefix;
select is(public.snapshot_object_metadata(:'run',bucket_id,name), null::jsonb,'no metadata outside eligible paths')
from storage.objects where not ((bucket_id || '/' || name) = any(:'visible'::text[]));
select ok(public.snapshot_object_metadata(pg_temp.k(999),:'bucket',:'path') is null
  and public.snapshot_object_metadata(null,:'bucket',:'path') is null
  and public.snapshot_sheet_paths(pg_temp.k(999),:'prefix',null) is null
  and public.file_backup_snapshot_page(pg_temp.k(999),0,1000) is null
  and public.snapshot_file_obligations(pg_temp.k(999),0,1000) is null,'a missing run grants no scope or empty success');
select ok(jsonb_array_length(public.file_backup_snapshot_page(pg_temp.k(101),0,5000)) = 1000
  and jsonb_array_length(public.snapshot_file_obligations(pg_temp.k(101),0,5000)) = 1000
  and public.file_backup_snapshot_page(pg_temp.k(101),1000,1) #>> '{0,position}' = '1001'
  and public.snapshot_file_obligations(pg_temp.k(101),1000,1) = '[{"position":1001,"obligation":null}]'::jsonb,
  'both position cursors resume after the cap even with an empty ledger');

savepoint many;
insert into storage.objects (bucket_id,name)
select 'documents', :'prefix' || '2-' || lpad(to_hex(n),8,'0') || '.pdf' from generate_series(1,997) n;
select public.snapshot_sheet_paths(:'run',:'prefix',null) as first \gset
select ok(jsonb_array_length(:'first'::jsonb -> 'paths') = 1000
  and :'first'::jsonb ->> 'next' = :'first'::jsonb #>> '{paths,999}'
  and public.snapshot_sheet_paths(:'run',:'prefix',:'first'::jsonb ->> 'next') =
    jsonb_build_object('paths',array[:'prefix' || '3-87654321.pdf', :'prefix' || '4-12345678.pdf'],'next',null),
  'sheet listing uses the last included full key and preserves the next two keys');
rollback to many;

savepoint flagged;
update private.file_backup_snapshot_items set gap = 'invalid_digest'
where snapshot_id = :'run' and source_id = pg_temp.k(71)::text and revision = 2;
select ok(public.snapshot_sheet_paths(:'run',:'prefix',null) is null
  and public.snapshot_object_metadata(:'run','documents',:'prefix' || '4-12345678.pdf') is null,
  'a flagged slot closes the group');
rollback to flagged;

select throws_ok(format('select public.register_snapshot_file(%L,%s,%L,%s,%L,%L)',
  :'run',:position,(select id from storage.objects where name = :'prefix' || '4-deadbeef.pdf'),:bytes,:'mime',:'digest'),
  'P0001','file_backup_snapshot_object_mismatch','a different upload cannot be registered at the captured position');
select throws_ok(format('select public.register_snapshot_file(%L,%s,%L,%s,%L,%L)',
  :'run',position,object_id,bytes,mime,digest), 'P0001','file_backup_snapshot_unresolved',
  'the ordinary file endpoint cannot bypass sheet proof')
from measured where source_id = pg_temp.k(71)::text;

savepoint unproven;
update private.file_backup_snapshot_items set sha256 = null
where snapshot_id = :'run' and source_id = pg_temp.k(71)::text and revision = 3;
select throws_ok($$ select public.register_snapshot_sheet(pg_temp.resolved(71)) $$,
  'P0001','file_backup_snapshot_unresolved','an unsigned historical path alone cannot prove its digest');
select is_empty($$select from private.file_backup_versions$$,'missing proof rolls back the entire sheet');
rollback to unproven;

delete from private.file_backup_deployment;
set local role file_backup_reconciler;
set local storage.operation = 'storage.object.get_authenticated';
select (public.capture_file_backup_snapshot(:'run') is null and public.file_backup_snapshot_page(:'run',0,1000) is null
  and public.snapshot_sheet_paths(:'run',:'prefix',null) is null
  and public.snapshot_object_metadata(:'run',:'bucket',:'path') is null
  and public.register_snapshot_file(:'run',:position,:'object_id',:bytes,:'mime',:'digest') is null
  and public.register_snapshot_sheet(:'proof') is null and public.snapshot_file_obligations(:'run',0,1000) is null
  and not exists (select from storage.objects)) as closed \gset
reset role;
select ok(:'closed'::boolean,'removing the marker closes all RPCs and downloads for existing snapshots');

insert into private.file_backup_deployment values (true);
set local role file_backup_reconciler;
select public.register_snapshot_sheet(:'proof') as sheet,
  public.register_snapshot_file(:'run',:position,:'object_id',:bytes,:'mime',:'digest') as invoice \gset
reset role;
select is(jsonb_array_length(:'sheet'::jsonb),4,'register every measured PDF, including the signed path-only input');
select results_eq($$select (value ->> 'item_position')::bigint, (value ->> 'version_id')::uuid
    from jsonb_array_elements(public.register_snapshot_sheet(pg_temp.resolved(71))) order by 1$$,
  $$select p.position,v.version_id from pdfs p join private.file_backup_versions v
    using (file_role,source_id,revision) order by 1$$,'sheet replay returns exactly the registered positions and IDs');
update private.file_backup_versions set committed_at = '2026-12-01T10:00:00.123456Z';
select manifest as claimed from public.claim_file_backup(:'invoice') \gset
update private.file_backup_versions set claim_token = null, claim_until = null, verified_at = '2026-12-01T10:00:01.123457Z'
where version_id = :'invoice';
insert into private.file_backup_retirements values (:'invoice','deleted','2026-12-01T10:00:02.123458Z');
set local timezone = 'Europe/Bucharest';
set local role file_backup_reconciler;
select public.snapshot_file_obligations(:'run',0,1000) as obligations \gset
reset role;
select is(:'obligations'::jsonb -> (:position - 1) -> 'obligation', jsonb_build_object(
  'manifest', :'claimed'::jsonb,'verifiedAt','2026-12-01T10:00:01.123457+00:00',
  'retirement',jsonb_build_object('organizationId',pg_temp.k(1),'versionId',:'invoice'::uuid,
    'reason','deleted','retiredAt','2026-12-01T10:00:02.123458+00:00')),
  'retired obligations preserve the copier manifest and every UTC microsecond');
select results_eq($$select (value ->> 'position')::bigint, value #>> '{obligation,manifest,versionId}'
    from jsonb_array_elements(public.snapshot_file_obligations(pg_temp.k(100),0,1000))$$,
  $$select s.position,v.version_id::text from snapshot s left join private.file_backup_versions v
    using (organization_id,file_role,source_id,revision) order by s.position$$,
  'one obligation per position, including history, null signatures and missing versions');
rollback to access;

savepoint disabled;
delete from private.file_backup_deployment;
select is_empty($$select * from private.register_snapshot_sheet(pg_temp.resolved(71))$$,
  'disabled registration returns no versions');
select is_empty($$select from private.file_backup_versions$$,'disabled registration writes nothing');
rollback to disabled;

select throws_ok(format('select * from private.register_snapshot_sheet(%L)',bad),
  'P0001','file_backup_snapshot_' || reason,why)
from (select pg_temp.resolved(71) as r, pg_temp.resolved(90) as itm) input
cross join lateral (values
  (r || '{"ok":false}', 'unresolved','failed resolution'),
  (r || jsonb_build_object('organization_id',pg_temp.k(8)), 'item_missing','foreign owner'),
  (r || jsonb_build_object('source_id',pg_temp.k(72)), 'unresolved','another continuation'),
  (r #- '{versions,1}', 'unresolved','missing unsigned fill'),
  (jsonb_set(r,'{versions,2}',r #> '{versions,1}'), 'measurement_mismatch','duplicate revision'),
  (jsonb_set(r,'{versions,1,position}',r #> '{versions,2,position}'), 'measurement_mismatch','wrong position'),
  (jsonb_set(r,'{versions,1,path}',to_jsonb(pg_temp.prefix(1) || '3-deadbeef.pdf')),
    'measurement_mismatch','a different upload cannot replace an unsigned fill'),
  (jsonb_set(r,'{versions,1,sha256}',to_jsonb(repeat('e',64))), 'measurement_mismatch','changed audit digest'),
  (jsonb_set(r,'{versions,2,path}',to_jsonb(pg_temp.prefix(2) || '2-abcddcba.pdf')),
    'measurement_mismatch','matching bytes on a different sheet'),
  (jsonb_set(r,'{versions,2,sha256}',to_jsonb(repeat('f',64))), 'unresolved','wrong signature output'),
  (jsonb_set(r,'{versions,2,size_bytes}','0'), 'measurement_mismatch','invalid length'),
  (jsonb_set(r,'{versions,2,content_type}','"image/jpeg"'), 'measurement_mismatch','non-PDF'),
  (jsonb_set(r,'{versions,2,object_id}',to_jsonb(gen_random_uuid())), 'object_mismatch','substituted object'),
  (jsonb_set(r,'{versions,0,size_bytes}','86'), 'object_mismatch','last object disagrees after earlier inserts'),
  (r #- '{signatures,0}', 'unresolved','omitted signature'),
  (jsonb_set(r,'{signatures,0,signature_id}',to_jsonb(pg_temp.k(75))), 'unresolved','live signature for voided row'),
  (jsonb_set(r,'{signatures,0,after_position}',r #> '{versions,1,position}'), 'unresolved','skipped revision'),
  (jsonb_set(itm,'{versions,2,path}',to_jsonb(replace(itm #>> '{versions,2,path}','1.pdf','1-12345678.pdf'))),
    'measurement_mismatch','ITM initial version must use its fixed name'),
  (jsonb_set(itm,'{signatures,1}',itm #> '{signatures,0}'), 'unresolved','duplicate ITM transition')
) t(bad,reason,why);

savepoint missing;
update private.file_backup_snapshot_items set path = null, sha256 = null
where snapshot_id = pg_temp.k(100) and source_id = pg_temp.k(71)::text and revision = 3;
select throws_ok($$ select * from private.register_snapshot_sheet(pg_temp.resolved(71)) $$,
  'P0001','file_backup_snapshot_unresolved','an unreferenced object cannot prove a fill');
delete from private.file_backup_snapshot_items where snapshot_id = pg_temp.k(100)
  and source_id = pg_temp.k(90)::text and digest_before = repeat('a',64);
select throws_ok($$ select * from private.register_snapshot_sheet(pg_temp.resolved(90)) $$,
  'P0001','file_backup_snapshot_unresolved','every ITM transition needs evidence');
delete from private.file_backup_snapshot_items where snapshot_id = pg_temp.k(100)
  and source_id = pg_temp.k(80)::text and kind = 'signature';
select throws_ok($$ select * from private.register_snapshot_sheet(pg_temp.resolved(80)) $$,
  'P0001','file_backup_snapshot_stale','live electronic evidence cannot be left out');
rollback to missing;

savepoint ambiguous;
set local session_replication_role = replica;
update public.signed_sheet_rows set voided_at = now() where signed_sheet_id = pg_temp.k(72);
set local session_replication_role = origin;
select throws_ok($$ select * from private.register_snapshot_sheet(pg_temp.resolved(71)) $$,
  'P0001','file_backup_snapshot_stale','the same voided record now points at two sheets');
rollback to ambiguous;

savepoint stale;
set local session_replication_role = replica;
update public.signed_sheet_rows set printed_as_text = true where signed_sheet_id = pg_temp.k(71);
delete from public.signed_sheets where id = pg_temp.k(72);
update public.test_sheet_signatures set client_id = pg_temp.k(9);
update public.itm_report_signatures set digest_after = repeat('e',64) where slot = 'legal_representative';
set local session_replication_role = origin;
select throws_ok(format('select * from private.register_snapshot_sheet(pg_temp.resolved(%s))',n),
  'P0001','file_backup_snapshot_stale',why)
from (values (71,'no matching voided row'),(72,'sheet deleted'),(80,'wrong signature client'),
  (90,'changed ITM evidence')) t(n,why);
rollback to stale;
select is_empty($$select from private.file_backup_versions$$,'failed groups leave no work');
select is_empty($$select from private.reconciled_file_objects$$,'failed groups leave no pins');

savepoint conflicts;
insert into private.deferred_file_removals (organization_id,bucket,path)
select pg_temp.k(1),'documents',path from pdfs where source_id = pg_temp.k(71)::text and revision = 2;
select throws_ok($$ select * from private.register_snapshot_sheet(pg_temp.resolved(71)) $$,
  'P0001','file_backup_snapshot_path_conflict','a deferred removal blocks the whole group');
select private.register_signed_file_backup(pg_temp.k(1),file_role,source_id::uuid,revision,path,sha256,86)
from pdfs where source_id = pg_temp.k(80)::text and revision = 2;
select throws_ok($$ select * from private.register_snapshot_sheet(pg_temp.resolved(80)) $$,
  'P0001','file_backup_version_mismatch','a conflicting writer measurement cannot be replaced');
rollback to conflicts;

create temp table published as
select private.register_signed_file_backup(pg_temp.k(1),file_role,source_id::uuid,revision,path,sha256,85) as id
from pdfs where source_id = pg_temp.k(71)::text and revision = 2;
savepoint retired_sheet;
insert into private.file_backup_retirements select id,'deleted',now() from published;
select throws_ok($$ select * from private.register_snapshot_sheet(pg_temp.resolved(71)) $$,
  'P0001','file_backup_snapshot_path_conflict','historical registration cannot revive retired work');
select is((select count(*) from private.file_backup_versions),1::bigint,'the preceding insert rolled back');
rollback to retired_sheet;

create temp table registered_sheets as
select * from (values (71),(72),(80),(90),(92)) t(n) cross join lateral private.register_snapshot_sheet(pg_temp.resolved(n));
select results_eq($$select r.item_position,v.source_id,v.revision,v.path,v.sha256,o.object_id from registered_sheets r
    join private.file_backup_versions v using (version_id) join private.reconciled_file_objects o using (version_id)
    order by 1$$,
  $$select position,source_id,revision,path,sha256,object_id from pdfs order by 1$$,
  'pin all measured versions including unsigned changes, a correction and both ITM rounds');
select results_eq($$select version_id from registered_sheets join pdfs on item_position = position
    where n = 71 and revision = 2$$,$$select id from published$$,'reuse an existing publication ID');
select results_eq($$select * from private.register_snapshot_sheet(pg_temp.resolved(71)) order by 1$$,
  $$select item_position,version_id from registered_sheets where n = 71 order by 1$$,'retry returns the same IDs');
set local storage.allow_delete_query = 'true';
select throws_ok($$delete from storage.objects where name = pg_temp.prefix(1) || '2-abcddcba.pdf'$$,
  '23514','reconciled_file_pending','a late cleanup cannot delete the historical object');
set local session_replication_role = replica;
update public.signed_sheets set version = version + 1 where id = pg_temp.k(71);
set local session_replication_role = origin;
select throws_ok($$ select * from private.register_snapshot_sheet(pg_temp.resolved(71)) $$,
  'P0001','file_backup_snapshot_stale','even a complete retry must observe a later save');
rollback to sheets;

create temp table registered as
select *,private.register_snapshot_file(pg_temp.k(100),position,object_id,bytes,mime,digest) as version_id
from measured where file_role not in ('signed-sheet','test-sheet','itm-report');
select results_eq($$select version_id,bucket,path,sha256,size_bytes,content_type from private.file_backup_versions order by 1$$,
  $$select version_id,bucket,path,digest,bytes,mime from registered order by 1$$,
  'every measured file uses the ordinary ledger with its exact metadata');
select is((select count(distinct file_role) from registered),14::bigint,'every single-file role registered');
select results_eq($$select private.register_snapshot_file(pg_temp.k(100),position,object_id,bytes,mime,digest)
    from registered order by position$$,$$select version_id from registered order by position$$,
  'all live retries return the same version IDs');
select throws_ok($$select private.register_snapshot_file(pg_temp.k(100),position,object_id,bytes,mime,repeat('6',64))
    from measured where file_role='invoice'$$,
  'P0001','file_backup_version_mismatch','an invoice retry cannot change the measured digest');
select is_empty($$select from private.file_backup_versions where verified_at is not null or claim_token is not null$$,
  'registration never verifies or claims work');

savepoint retired;
insert into private.file_backup_retirements select version_id,'deleted',now() from registered where file_role='invoice';
select throws_ok($$ select pg_temp.register(null,'invoice') $$,
  'P0001','file_backup_snapshot_path_conflict','even a matching ledger row cannot revive a retired version');
rollback to retired;

savepoint issue;
set local session_replication_role = replica;
update public.document_revisions set status = 'superseded', superseded_at = now() where id = pg_temp.k(23);
update public.document_revisions set status = 'issued', issued_at = now(), pdf_sha256 = draft_sha256 where id = pg_temp.k(24);
set local session_replication_role = origin;
select private.retire_document_draft(r) from public.document_revisions r where id = pg_temp.k(24);
select throws_ok($$ select pg_temp.register(24,'draft-pdf') $$,
  'P0001','file_backup_snapshot_stale','even an already registered draft is stale after issue');
select private.capture_file_backup_snapshot(pg_temp.k(103));
select ok((select private.register_snapshot_file(s.snapshot_id,s.position,m.object_id,m.bytes,m.mime,m.digest)
  from private.file_backup_snapshot_page(pg_temp.k(103),0,1000) s join measured m using (path)
  where s.source_id = pg_temp.k(24)::text and s.file_role='issued-pdf') is not null,
  'the issued role can reuse its own retired draft object');
rollback to issue;

set local storage.allow_delete_query = 'true';
update private.file_backup_snapshots set cutoff = now() - interval '8 days', last_used_at = null where id = pg_temp.k(100);
select public.capture_file_backup_snapshot(pg_temp.k(104));
select is_empty($$select from private.file_backup_snapshot_items where snapshot_id = pg_temp.k(100)$$,
  'a new capture expires the old positions');
select is(public.snapshot_file_obligations(pg_temp.k(100),0,1), null::jsonb, 'an expired capture has no readable header');
select results_eq($$select version_id from private.file_backup_versions order by 1$$,
  $$select version_id from registered order by 1$$, 'expiration keeps all registered obligations');
select throws_ok($$delete from storage.objects where bucket_id='billing-invoices'$$,
  '23514','reconciled_file_pending','discarding a snapshot cannot release pending bytes');
select throws_ok($$update storage.objects set metadata='{}' where bucket_id='client-files'$$,
  '23514','reconciled_file_pending','a late overwrite cannot replace a measured object');
select ok(public.complete_file_backup(r.version_id,c.claim_token),'the normal copier can complete a reconciled file')
from registered r cross join lateral public.claim_file_backup(r.version_id) c where r.file_role='invoice';
select lives_ok($$delete from storage.objects where bucket_id='billing-invoices'$$,
  'verification releases the reconciled hold');
rollback to reconciliation;

delete from private.file_backup_deployment;
update private.file_backup_snapshots set cutoff = now() - interval '8 days', last_used_at = null;
select ok(public.capture_file_backup_snapshot(pg_temp.k(100)) is null
  and public.file_backup_snapshot_page(pg_temp.k(101),0,1) is null
  and public.snapshot_file_obligations(pg_temp.k(102),0,1) is null, 'disabled access cannot renew a scan');
select is((select count(*) from private.file_backup_snapshots where last_used_at is null),3::bigint,
  'disabled capture neither expires nor extends existing runs');
select is(private.register_snapshot_file(pg_temp.k(100),1,null,null,null,null),null::uuid,
  'a disabled deployment cannot reconcile an existing snapshot');
select is_empty($$select from private.file_backup_snapshot_page(pg_temp.k(101),0,1000)$$,
  'without the marker even saved results cannot be paged');

insert into private.file_backup_deployment values (true);
select is(jsonb_array_length(public.file_backup_snapshot_page(pg_temp.k(101),0,1)),1,'resume the item scan');
select is(jsonb_array_length(public.snapshot_file_obligations(pg_temp.k(102),0,1)),1,'resume the obligation scan');
insert into private.file_backup_snapshots (id, cutoff, visibility, unknown_buckets)
select pg_temp.k(n), now() - age, pg_current_snapshot(), '{}'
from (values (105, interval '11 days'), (106, interval '10 days'), (107, interval '9 days'),
  (108, interval '6 days 23 hours')) runs(n, age);
select public.capture_file_backup_snapshot(pg_temp.k(100));
select results_eq($$select id from private.file_backup_snapshots order by id$$,
  $$select pg_temp.k(n) from unnest(array[100,101,102,107,108]) n$$,
  'a retry expires at most two idle runs, oldest first');
select public.capture_file_backup_snapshot(pg_temp.k(109));
select results_eq($$select id from private.file_backup_snapshots order by id$$,
  $$select pg_temp.k(n) from unnest(array[100,101,102,108,109]) n$$,
  'a later capture drains the backlog but keeps retries, active pages and recent captures');
select * from finish();
rollback;
