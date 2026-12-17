begin;
select no_plan();

create function pg_temp.key(n int) returns uuid language sql immutable as $$
  select ('a8c00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.service() returns void language sql as $$
  select set_config('role','service_role',true),
    set_config('request.jwt.claims','{"role":"service_role"}',true),
    set_config('request.headers',json_build_object('x-audit-actor',pg_temp.key(1))::text,true);
$$;
create function pg_temp.member() returns void language sql as $$
  select set_config('role','authenticated',true),
    set_config('request.jwt.claims',json_build_object('role','authenticated','sub',pg_temp.key(1))::text,true);
$$;

insert into auth.users (id,email) values (pg_temp.key(1),'revisions@example.test');
insert into public.organizations (id,name) values (pg_temp.key(10),'Consult');
insert into public.organization_members (user_id,organization_id,role)
values (pg_temp.key(1),pg_temp.key(10),'owner');
insert into public.clients (id,organization_id,legal_name,cui,stage)
values (pg_temp.key(20),pg_temp.key(10),'Rapid Livrări S.R.L.','1590082','client');
insert into public.work_accident_cases
  (id,organization_id,client_id,kind,occurred_at,outside_company_name,outside_address,description,suggested_route,start)
values (pg_temp.key(30),pg_temp.key(10),pg_temp.key(20),'accident',now(),'Rapid Livrări',
  'Cluj-Napoca','Cădere la rampă.','commission','event');
insert into public.client_documents (id,organization_id,client_id,work_accident_case_id,type_key,title,document_group)
values (pg_temp.key(40),pg_temp.key(10),pg_temp.key(20),null,'decision_training','Decizie','documentation_set'),
  (pg_temp.key(41),pg_temp.key(10),pg_temp.key(20),pg_temp.key(30),'accident_dossier','Dosar','other');

create function pg_temp.path(n int) returns text language sql immutable as $$
  select pg_temp.key(10) || '/' || pg_temp.key(20) || '/' || pg_temp.key(case when n >= 70 then 41 else 40 end)
    || '/1-' || lpad(n::text,32,'0') || case when n >= 60 then '.pdf' else '.docx' end;
$$;
create function pg_temp.store(n int) returns void language sql as $$
  insert into storage.objects (id,bucket_id,name,metadata)
  values (pg_temp.key(n),'documents',pg_temp.path(n),jsonb_build_object('size',8,'mimetype',
    case when n >= 60 then 'application/pdf'
      else 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' end));
$$;
create function pg_temp.save(n int, previous int default null, extra jsonb default '{}')
returns table (revision_id uuid, backup_version_id uuid, remove_path text) language sql as $$
  select * from public.publish_document_draft(pg_temp.key(1),jsonb_build_object(
    'document_id',pg_temp.key(case when n >= 70 then 41 else 40 end),
    'id',(select id from public.document_revisions where document_id = pg_temp.key(case when n >= 70 then 41 else 40 end)
      and previous is not null), 'revision',1,
    case when n >= 70 then 'pdf_path' else 'docx_path' end,pg_temp.path(n),
    'draft_object_id',pg_temp.key(n),'draft_sha256',repeat(case when n % 2 = 0 then 'a' else 'b' end,64),
    'draft_size_bytes',8) || extra,pg_temp.path(previous));
$$;
create function pg_temp.issue(n int, pdf int default null)
returns table (word_backup_version_id uuid, pdf_backup_version_id uuid) language sql as $$
  select * from public.issue_document_revision(pg_temp.key(1),
    (select id from public.document_revisions where document_id = pg_temp.key(case when n >= 70 then 41 else 40 end)),
    pg_temp.path(n),repeat(case when n % 2 = 0 then 'a' else 'b' end,64),8,
    case when pdf is not null then jsonb_build_object('id',pg_temp.key(pdf),'path',pg_temp.path(pdf),
      'size',8,'sha256',repeat('c',64)) end);
$$;
create function pg_temp.discard(n int) returns text language sql as $$
  select remove_path from public.delete_document_draft(pg_temp.key(1),
    (select id from public.document_revisions where docx_path is not null),pg_temp.path(n));
$$;

select pg_temp.member();
select throws_ok($$ select pg_temp.save(50) $$,'42501',null,'members cannot assert file metadata');
select throws_ok($$ select pg_temp.store(50) $$,'42501',null,'members cannot upload revision files directly');
select pg_temp.service();
select throws_ok($$ delete from public.document_revisions $$,'42501',null,'even service deletes go through a transaction');
select pg_temp.store(n) from unnest(array[50,51,52,53,54,55,60,61,70,71,72]) n;
select throws_ok($$ select pg_temp.save(50,null,'{"draft_object_id":null}') $$,
  '23514',null,'a new draft must identify the uploaded object');
select throws_ok($$ select pg_temp.save(50,null,'{"draft_size_bytes":9}') $$,'23514',null,'reject a wrong length');
select throws_ok($$ select pg_temp.save(50,null,'{"draft_sha256":"a"}') $$,'23514',null,'reject a malformed hash');
select throws_ok($$ select pg_temp.save(50,null,jsonb_build_object('draft_object_id',pg_temp.key(51))) $$,
  '23514',null,'reject a different Storage object');
select throws_ok($$ select pg_temp.save(60) $$,'23514',null,'a PDF cannot be published as Word');
select is((select backup_version_id from pg_temp.save(50)),null::uuid,'disabled publication returns no work');
select is((select remove_path from pg_temp.save(51,50)),pg_temp.path(50),'disabled replacement releases its source');
select is((select draft_save from public.document_revisions),2,'the source counts saves without the ledger');
reset role;
select is_empty($$ select from private.file_backup_versions $$,'disabled saves have no ledger entries');
select is_empty($$ select from private.deferred_file_removals $$,'disabled saves defer nothing');
insert into private.file_backup_deployment values (true);

select pg_temp.service();
select * from pg_temp.save(52,51) \gset first_
select ok(:'first_backup_version_id' is not null,'the first recorded save gets a version');
select results_eq($$ select backup_version_id is not null, remove_path from pg_temp.save(53,52) $$,
  $$ values (true,null::text) $$,'a rapid second save holds the unverified first file');
select throws_ok($$ select pg_temp.save(54,52) $$,'DOC02',null,'a stale save loses');
select throws_ok($$ select pg_temp.discard(52) $$,'DOC02',null,'a stale discard loses');
select throws_ok($$ select pg_temp.issue(52,60) $$,'DOC02',null,'a PDF rendered from the old draft cannot issue');
select throws_ok($$ select public.issue_document_revision(pg_temp.key(1),
  (select id from public.document_revisions),pg_temp.path(53),repeat('c',64),8) $$,
  '23514',null,'issued bytes must agree with the committed draft');
select throws_ok($$ select public.issue_document_revision(pg_temp.key(1),
  (select id from public.document_revisions),pg_temp.path(53),repeat('b',64),9) $$,
  '23514',null,'issuance checks the source length against Storage');
select throws_ok($$ select public.issue_document_revision(pg_temp.key(1),
  (select id from public.document_revisions),pg_temp.path(53),repeat('b',64),8,
  jsonb_build_object('path',pg_temp.path(60),'size',8,'sha256',repeat('c',64))) $$,
  '23514',null,'a converted PDF must identify the new upload');
select pg_temp.member();
select results_eq($$ select name from storage.objects where bucket_id = 'documents' $$,
  $$ select pg_temp.path(53) $$,'only the current file is visible, including after a lost race');
reset role;
select results_eq($$ select revision,path,sha256,size_bytes from private.file_backup_versions order by revision $$,
  $$ values (3,pg_temp.path(52),repeat('a',64),8::bigint),(4,pg_temp.path(53),repeat('b',64),8::bigint) $$,
  'the two saves have distinct immutable sources and independent numbers');
select results_eq($$ select path from private.deferred_file_removals $$,$$ select pg_temp.path(52) $$,
  'only the old draft awaits removal');
select results_eq($$ select version_id,reason from private.file_backup_retirements $$,
  format('select %L::uuid, %L::text',:'first_backup_version_id','replaced'),'failed issuance leaves the latest draft live');

set local storage.allow_delete_query = 'true';
select is_empty($$ delete from storage.objects where name = pg_temp.path(52) returning id $$,
  'a direct removal cannot discard a pending source');
select is_empty($$ delete from storage.objects where name = pg_temp.path(53) returning id $$,
  'nor the live draft');
select throws_ok($$ update storage.objects set metadata = '{}' where name = pg_temp.path(53) $$,
  '23514','document_backup_pending','a pending object cannot be overwritten');

savepoint discard;
select pg_temp.service();
select is(pg_temp.discard(53),null::text,'discard withholds an unverified draft');
reset role;
select results_eq($$ select path from private.deferred_file_removals order by path $$,
  $$ values (pg_temp.path(52)),(pg_temp.path(53)) $$,'discard defers both outstanding saves');
select results_eq($$ select revision,reason from private.file_backup_versions
  join private.file_backup_retirements using (version_id) order by revision $$,
  $$ values (3,'replaced'),(4,'deleted') $$,'discard leaves the earlier retirement intact');
rollback to discard;

savepoint verified;
select version_id as second_id from private.file_backup_versions where revision = 4 \gset
select claim_token as token from public.claim_file_backup(:'second_id') \gset
select ok(public.complete_file_backup(:'second_id',:'token'),'the newest version completes first');
select is((select manifest->>'path' from public.claim_file_backup(:'first_backup_version_id')),
  pg_temp.path(52),'the first version can still be claimed from its own source');
select pg_temp.service();
select is(pg_temp.discard(53),null::text,'a verified draft also waits for its retirement marker');
reset role;
select results_eq($$ select path from private.deferred_file_removals order by path $$,
  $$ values (pg_temp.path(52)),(pg_temp.path(53)) $$,'discard queues the verified draft');
rollback to verified;

alter table private.file_backup_versions add constraint deny_pdf check (file_role <> 'issued-pdf');
select pg_temp.service();
select throws_ok($$ select pg_temp.issue(53,60) $$,'23514',null,'failure registering the PDF rolls back issuance');
reset role;
alter table private.file_backup_versions drop constraint deny_pdf;
select is((select count(*) from private.file_backup_versions),2::bigint,'the Word registration also rolled back');
select is((select count(*) from private.file_backup_retirements),1::bigint,'draft retirement also rolled back');
select pg_temp.service();
select results_eq($$ select word_backup_version_id is not null,pdf_backup_version_id is not null
  from pg_temp.issue(53,60) $$,$$ values (true,true) $$,'issuance registers both files');
select throws_ok($$ select pg_temp.save(54,53) $$,'DOC02',null,'issuance wins against a delayed save');
select throws_ok($$ select pg_temp.issue(53,61) $$,'DOC02',null,'only one converted PDF wins');
reset role;
select results_eq($$ select v.file_role,v.revision,v.path,r.reason from private.file_backup_versions v
  left join private.file_backup_retirements r using(version_id) order by v.file_role,v.revision $$,
  $$ values ('draft-word',3,pg_temp.path(52),'replaced'),('draft-word',4,pg_temp.path(53),'replaced'),
    ('issued-pdf',1,pg_temp.path(60),null),('issued-word',1,pg_temp.path(53),null) $$,
  'a shared path retires only its draft identity');
select is((select count(*) from private.deferred_file_removals),1::bigint,'the issued source stays live');

select pg_temp.service();
select pg_temp.save(70);
select throws_ok($$ select pg_temp.issue(70) $$,'WAC07',null,'the dossier snapshot is still required');
select pg_temp.save(71,70,jsonb_build_object('data_snapshot',jsonb_build_object('sourceState',
  public.work_accident_dossier_source_state(pg_temp.key(30)))));
select results_eq($$ select word_backup_version_id,pdf_backup_version_id is not null from pg_temp.issue(71) $$,
  $$ values (null::uuid,true) $$,'a numbered dossier issues just its source PDF');
reset role;
select results_eq($$ select file_role,revision,path,reason from private.file_backup_versions
  left join private.file_backup_retirements using (version_id) where path in (pg_temp.path(70),pg_temp.path(71))
  order by file_role,revision $$,
  $$ values ('draft-pdf',1,pg_temp.path(70),'replaced'),('draft-pdf',2,pg_temp.path(71),'replaced'),
    ('issued-pdf',1,pg_temp.path(71),null) $$,'both dossier drafts retire even when the file is reused');

savepoint automatic;
select from public.register_built_in_template_version('decision_training','Decizie','built-in/test/1.docx',
  repeat('1',64),'correction',null);
select from public.register_built_in_template_version('decision_training','Decizie','built-in/test/2.docx',
  repeat('2',64),'legal','Test');
insert into public.regeneration_jobs (id,organization_id,type_key,requested_by,total_count)
values (pg_temp.key(80),pg_temp.key(10),'decision_training',pg_temp.key(1),1);
insert into public.regeneration_job_items (job_id, client_id) values (pg_temp.key(80),pg_temp.key(20));
insert into storage.objects (id,bucket_id,name,metadata)
select pg_temp.key(81),'documents',replace(name,'/1-','/2-'),metadata from storage.objects where id = pg_temp.key(54);
insert into public.document_revisions (organization_id,document_id,revision,docx_path,template_version_id,edited_at)
select pg_temp.key(10),pg_temp.key(40),2,replace(pg_temp.path(55),'/1-','/2-'),id,now()
from public.document_template_versions where sha256 = repeat('1',64);
create function pg_temp.regenerate() returns uuid language sql as $$
  select (public.publish_document_draft(pg_temp.key(1),
    jsonb_build_object('document_id',pg_temp.key(40),'revision',2,'id',r.id,'draft_object_id',pg_temp.key(81),
      'docx_path',replace(pg_temp.path(54),'/1-','/2-'),'draft_size_bytes',8,'draft_sha256',repeat('d',64),
      'template_version_id',(select id from public.document_template_versions where sha256 = repeat('2',64))),
    r.docx_path,pg_temp.key(80))).backup_version_id
  from public.document_revisions r where document_id = pg_temp.key(40) and revision = 2;
$$;
set local role service_role;
set local request.headers = '{}';
select throws_ok($$ select pg_temp.regenerate() $$,'DOC02',null,'an intervening hand edit stops automatic regeneration');
reset role;
update public.document_revisions set edited_at = null where revision = 2;
set local role service_role;
select ok(pg_temp.regenerate() is not null,'the queued job can regenerate an untouched draft');
rollback to automatic;

savepoint archived;
update public.clients set archived_at = now() where id = pg_temp.key(20);
select is_empty($$ select from public.delete_archived_client(pg_temp.key(10),pg_temp.key(20))
  where path in (pg_temp.path(52),pg_temp.path(53),pg_temp.path(60),pg_temp.path(70),pg_temp.path(71)) $$,
  'the archived sweep holds all committed paths');
select is((select count(*) from private.file_backup_retirements where reason='deleted'),3::bigint,
  'only live issued versions acquire deletion retirements');
rollback to archived;

select pg_temp.member();
select count(*) from public.prepare_work_accident_delete(pg_temp.key(20),pg_temp.key(30));
select results_eq($$ select document_paths from public.work_accident_objects_to_remove(pg_temp.key(20),pg_temp.key(30)) $$,
  $$ select array[pg_temp.path(72)] $$,'case deletion releases the orphan alone');
select pg_temp.service();
select throws_ok($$ select pg_temp.store(73) $$,'23514',null,'a late upload cannot repopulate the prepared case');
select throws_ok($$ select pg_temp.save(72,71) $$,'WAC01',null,'a prepared case blocks publication');

select * from finish();
rollback;
