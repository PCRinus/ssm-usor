begin;
select no_plan();

create function pg_temp.key(n int) returns uuid language sql immutable as $$
  select ('cb000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid;
$$;
create function pg_temp.member(n int) returns void language sql as $$
  select set_config('role','authenticated',true),
    set_config('request.jwt.claims',json_build_object('role','authenticated','sub',pg_temp.key(n))::text,true);
$$;
create function pg_temp.service(n int default null) returns void language sql as $$
  select set_config('role','service_role',true),
    set_config('request.jwt.claims','{"role":"service_role"}',true),
    set_config('request.headers',json_build_object('x-audit-actor',pg_temp.key(n))::text,true);
$$;
insert into auth.users (id,email) values (pg_temp.key(1),'owner@example.test'), (pg_temp.key(2),'member@example.test');
insert into public.organizations (id,name) values (pg_temp.key(10),'Consult');
insert into public.organization_members (user_id,organization_id,role)
values (pg_temp.key(1),pg_temp.key(10),'owner'),(pg_temp.key(2),pg_temp.key(10),'specialist');
insert into public.clients (id,organization_id,legal_name,cui,stage)
values (pg_temp.key(20),pg_temp.key(10),'Rapid Livrări S.R.L.','1590082','lead');
insert into public.client_documents (id,organization_id,client_id,type_key,title,document_group,owners_only)
values (pg_temp.key(30),pg_temp.key(10),pg_temp.key(20),'service_contract','Contract','other',true);
create function pg_temp.path(n int) returns text language sql immutable strict as $$
  select pg_temp.key(10) || '/' || pg_temp.key(20) || '/' || pg_temp.key(30) || '/1-'
    || lpad(n::text,32,'0') || '.signed.pdf';
$$;
insert into public.document_revisions (id,organization_id,document_id,revision,docx_path,status,issued_at,docx_sha256)
values (pg_temp.key(40),pg_temp.key(10),pg_temp.key(30),1,pg_temp.key(10) || '/contract.docx','issued',now(),repeat('a',64));
insert into public.document_revisions (id,organization_id,document_id,revision,docx_path)
values (pg_temp.key(41),pg_temp.key(10),pg_temp.key(30),2,pg_temp.key(10) || '/draft.docx');
insert into public.service_contract_sends
  (id,organization_id,document_id,revision_id,sent_to,token_hash,return_expires_at,return_uploads)
values (pg_temp.key(50),pg_temp.key(10),pg_temp.key(30),pg_temp.key(40),'client@test.example',repeat('c',64),
  now()+interval '60 days',1);
insert into storage.objects (id,bucket_id,name,metadata)
select pg_temp.key(n),'documents',pg_temp.path(n),jsonb_build_object('size',10,'mimetype',
  case when n=69 then 'text/plain' else 'application/pdf' end) from generate_series(60,69) n;
create function pg_temp.attach(n int, count_before int, previous int default null, confirmed boolean default false,
  member int default 1, extra jsonb default '{}', rev int default 40)
returns table (uploaded_at timestamptz, backup_version_id uuid, remove_path text) language sql as $$
  select * from public.publish_document_signed_copy(pg_temp.key(rev),count_before,confirmed,
    jsonb_build_object('path',pg_temp.path(n),'id',pg_temp.key(n),'size',10,'sha256',repeat('a',64)) || extra,
    pg_temp.path(previous),pg_temp.key(member),pg_temp.key(50),repeat('c',64),1);
$$;
create function pg_temp.remove(n int, confirmed boolean) returns text language sql as $$
  select remove_path from public.remove_document_signed_copy(pg_temp.key(40),pg_temp.key(1),pg_temp.path(n),confirmed);
$$;
create function pg_temp.confirm(n int) returns void language sql as $$
  select public.confirm_document_signed_copy(pg_temp.key(40),pg_temp.key(1),pg_temp.path(n));
$$;

select pg_temp.member(1);
select throws_ok($$ select pg_temp.attach(60,0) $$,'42501',null,'members cannot assert measurements');
select throws_ok($$ update public.document_signed_copies set sha256 = repeat('a',64) $$,'42501',null,'no direct replacement');
select throws_ok($$ insert into storage.objects (bucket_id,name) values ('documents',pg_temp.path(80)) $$,
  '42501',null,'members cannot bypass the trusted upload');
select pg_temp.service(2);
select throws_ok($$ select pg_temp.attach(60,0,null,false,2) $$,'DOC01',null,'a contract requires an owner');
select throws_ok($$ select pg_temp.attach(60,0) $$,'42501',null,'the member must match the audit actor');
select pg_temp.service(1);
select throws_ok($$ delete from public.document_signed_copies $$,'42501',null,'service goes through retirement too');
select throws_ok($$ select pg_temp.attach(60,0,rev=>41) $$,'DOC02',null,'a draft takes no signed copy');
select throws_ok($$ select pg_temp.attach(60,0,extra=>'{"size":9}') $$,'23514',null,'length must match');
select throws_ok($$ select pg_temp.attach(60,0,extra=>'{"sha256":"bad"}') $$,'23514',null,'digest is required');
select throws_ok($$ select pg_temp.attach(60,0,extra=>jsonb_build_object('id',pg_temp.key(61))) $$,
  '23514',null,'check the object ID');
select throws_ok($$ select pg_temp.attach(69,0) $$,'23514',null,'only PDFs');
insert into storage.objects (id,bucket_id,name,metadata) values (pg_temp.key(80),'documents',
  replace(pg_temp.path(80),'/1-','/2-'),'{"size":10,"mimetype":"application/pdf"}');
select throws_ok($$ select pg_temp.attach(80,0,extra=>jsonb_build_object('path',replace(pg_temp.path(80),'/1-','/2-'))) $$,
  '23514',null,'an uploaded object for another revision cannot be published');
select is((select backup_version_id from pg_temp.attach(60,0)),null::uuid,'disabled attachment has no work');
select ok((select source='owner' and uploaded_by=pg_temp.key(1) and confirmed_by=uploaded_by and confirmed_at=uploaded_at
  from public.document_signed_copies),'an owner attachment starts confirmed');
select is(pg_temp.remove(60,true),pg_temp.path(60),'release the canonical path on removal');
reset role;
select is_empty($$ select from private.file_backup_versions $$,'disabled publication did not register');
select is_empty($$ select from private.file_backup_retirements $$,'disabled removal did not retire');
select is_empty($$ select from private.deferred_file_removals $$,'disabled removal did not defer');
insert into private.file_backup_deployment values (true);
savepoint downgrade;
insert into public.subscriptions (organization_id, plan, status) values (pg_temp.key(10),'start','active');
select pg_temp.service(1);
select throws_ok($$ select pg_temp.attach(61,1) $$,'CLL03',null,'Start prevents the owner changing a lead');
select pg_temp.service();
select lives_ok($$ select pg_temp.attach(61,1,member=>null) $$,'a return link still works after a downgrade');
rollback to downgrade;

select pg_temp.service();
select throws_ok($$ select pg_temp.attach(61,0,member=>null) $$,'DOC02',null,'an intervening attach and removal invalidate a stale return');
update public.service_contract_sends set token_hash=null;
select throws_ok($$ select pg_temp.attach(61,1,member=>null) $$,'DOC02',null,'revoked token');
update public.service_contract_sends set token_hash=repeat('c',64),return_expires_at=now();
select throws_ok($$ select pg_temp.attach(61,1,member=>null) $$,'DOC02',null,'expired while uploading');
update public.service_contract_sends set return_expires_at=now()+interval '1 day',return_uploads=2;
select throws_ok($$ select pg_temp.attach(61,1,member=>null) $$,'DOC02',null,'a later attempt invalidates a delayed upload');
update public.service_contract_sends set return_uploads=1;
reset role;
savepoint superseded;
update public.document_revisions set status='superseded',superseded_at=now() where id=pg_temp.key(40);
select pg_temp.service();
select throws_ok($$ select pg_temp.attach(61,1,member=>null) $$,'DOC02',null,'a delayed return loses to issuance');
select pg_temp.service(1);
select throws_ok($$ select pg_temp.attach(61,1) $$,'DOC02',null,'a delayed owner attachment loses to issuance');
rollback to superseded;

select pg_temp.service();
select * from pg_temp.attach(61,1,member=>null) \gset first_
select ok((select source='client' and confirmed_at is null and uploaded_by is null and confirmed_by is null
  from public.document_signed_copies),'received copy awaits confirmation');
select results_eq($$ select backup_version_id is not null,remove_path from pg_temp.attach(62,2,61,false,null) $$,
  $$ values (true,null::text) $$,'a second return holds the first pending source');
select pg_temp.service(1);
select throws_ok($$ select pg_temp.confirm(61) $$,'DOC02',null,'confirmation cannot accept a newer return');
select throws_ok($$ select pg_temp.remove(61,false) $$,'DOC02',null,'removal cannot delete a newer return');
select lives_ok($$ select pg_temp.confirm(62) $$,'an owner confirms the received copy');
select throws_ok($$ select pg_temp.confirm(62) $$,'DOC02',null,'no competing confirmation');
select throws_ok($$ select pg_temp.remove(62,false) $$,'DOC02',null,'confirmation blocks an in-flight removal');
select pg_temp.service();
select throws_ok($$ select pg_temp.attach(63,3,62,false,null) $$,'DOC02',null,'confirmation blocks an in-flight return');
select throws_ok($$ select pg_temp.attach(63,3,62,true,null) $$,'DOC02',null,'even knowing the confirmed state cannot reopen the link');
select pg_temp.member(2);
select is_empty($$ select from public.document_signed_copy_counts $$,'the counter follows revision access');
select is_empty($$ select from public.document_signed_copies $$,'a specialist cannot read contract copies');
select is_empty($$ select from storage.objects where bucket_id='documents' $$,'nor their files');
select pg_temp.member(1);
select results_eq($$ select name from storage.objects where bucket_id='documents' $$,
  $$ select pg_temp.path(62) $$,'only the current object is visible');
select is((select attachments from public.document_signed_copy_counts),3,'confirmation does not publish');
reset role;
select results_eq($$ select revision,path,sha256,size_bytes from private.file_backup_versions order by revision $$,
  $$ values (2,pg_temp.path(61),repeat('a',64),10::bigint),(3,pg_temp.path(62),repeat('a',64),10::bigint) $$,
  'even identical bytes produce distinct publications');
select is((select reason from private.file_backup_retirements where version_id=:'first_backup_version_id'),
  'replaced','retire only the replaced copy');
select ok(exists(select from audit.events where table_name='document_signed_copies' and row_id=pg_temp.key(40)
  and actor_id=pg_temp.key(1) and source='api'),'retain the audited actor');
select throws_ok($$ update storage.objects set metadata='{}' where name=pg_temp.path(61) $$,
  '23514',null,'the pending source cannot be overwritten');
savepoint failed;
alter table private.file_backup_versions add constraint fail_registration check (revision < 4);
select pg_temp.service(1);
select throws_ok($$ select pg_temp.attach(63,3,62,true) $$,'23514',null,'registration failure rolls back publication');
reset role;
select is((select attachments from public.document_signed_copy_counts),3,'failed publication did not consume a number');
select is((select storage_path from public.document_signed_copies),pg_temp.path(62),'the earlier file is still current');
select is((select count(*) from private.file_backup_retirements),1::bigint,'retirement rolled back too');
rollback to failed;

savepoint restored;
delete from private.file_backup_deployment;
select pg_temp.service(1);
select is(pg_temp.remove(62,true),null::text,'a disabled deployment still holds outstanding sources');
reset role;
select is((select count(*) from private.deferred_file_removals),1::bigint,'recording off schedules no removal');
select is((select count(*) from private.file_backup_retirements),1::bigint,'recording off adds no retirement');
rollback to restored;

savepoint verified;
select version_id as id from private.file_backup_versions where revision=3 \gset
select claim_token as token from public.claim_file_backup(:'id') \gset
select ok(public.complete_file_backup(:'id',:'token'),'verify the latest version');
select pg_temp.service(1);
select is((select remove_path from pg_temp.attach(63,3,62,true)),null::text,
  'replacement withholds even a verified predecessor');
reset role;
select is((select count(*) from private.deferred_file_removals where path=pg_temp.path(62)),1::bigint,
  'the verified predecessor is queued');
rollback to verified;

select pg_temp.service(1);
select is(pg_temp.remove(62,true),null::text,'removal holds an unverified copy');
select * from pg_temp.attach(63,3) \gset third_
select throws_ok($$ select pg_temp.attach(64,3) $$,'DOC02',null,'a stale owner upload loses');
reset role;
select is((select revision from private.file_backup_versions where version_id=:'third_backup_version_id'),4,
  'reattachment advances the independent counter');
select is((select docx_sha256 from public.document_revisions where id=pg_temp.key(40)),repeat('a',64),
  'the issued content is unchanged');
select is((select count(*) from private.deferred_file_removals),2::bigint,'hold both pending predecessors');
select is((select reason from private.file_backup_retirements join private.file_backup_versions using(version_id)
  where revision=3),'deleted','the removed copy was deleted');
update public.clients set archived_at=now();
select pg_temp.service(1);
select throws_ok($$ select pg_temp.remove(63,true) $$,'CLA01',null,'an archive freezes the copy');
select is_empty($$ select from public.delete_archived_client(pg_temp.key(10),pg_temp.key(20))
  where path in (pg_temp.path(61),pg_temp.path(62),pg_temp.path(63)) $$,'client deletion holds all pending copies');
reset role;
select is((select reason from private.file_backup_retirements where version_id=:'third_backup_version_id'),
  'deleted','client deletion retires the last copy');
select is((select reason from private.file_backup_retirements where version_id=:'first_backup_version_id'),
  'replaced','client deletion preserves earlier retirements');
select is_empty($$ select from public.document_signed_copy_counts $$,'the counter ends with its revision');
insert into public.clients (id,organization_id,legal_name,cui,stage)
values (pg_temp.key(21),pg_temp.key(10),'Rapid Livrări S.R.L.','1590082','client');
insert into public.work_accident_cases
  (id,organization_id,client_id,kind,occurred_at,outside_company_name,outside_address,description,suggested_route,start)
values (pg_temp.key(70),pg_temp.key(10),pg_temp.key(21),'accident',now(),'Rapid Livrări',
  'Cluj-Napoca','Cădere la rampă.','commission','event');
insert into public.client_documents (id,organization_id,client_id,work_accident_case_id,type_key,title,document_group)
values (pg_temp.key(71),pg_temp.key(10),pg_temp.key(21),pg_temp.key(70),'accident_dossier','Dosar','other');
create function pg_temp.folder() returns text language sql immutable as $$
  select pg_temp.key(10)||'/'||pg_temp.key(21)||'/'||pg_temp.key(71)||'/1-';
$$;
insert into public.document_revisions (id,organization_id,document_id,revision,pdf_path,status,issued_at,pdf_sha256)
values (pg_temp.key(72),pg_temp.key(10),pg_temp.key(71),1,pg_temp.folder()||repeat('a',32)||'.pdf','issued',now(),repeat('a',64));
insert into storage.objects (id,bucket_id,name,metadata) values (pg_temp.key(73),'documents',
  pg_temp.folder()||repeat('b',32)||'.signed.pdf','{"size":10,"mimetype":"application/pdf"}');
select pg_temp.service(1);
select lives_ok($$ select pg_temp.attach(73,0,rev=>72,extra=>jsonb_build_object(
  'path',pg_temp.folder()||repeat('b',32)||'.signed.pdf')) $$,'a numbered dossier can hold a signed attachment');
select pg_temp.member(1);
select count(*) from public.prepare_work_accident_delete(pg_temp.key(21),pg_temp.key(70));
select is((select document_paths from public.work_accident_objects_to_remove(pg_temp.key(21),pg_temp.key(70))),
  '{}'::text[],'case deletion retains an unverified attachment');
select pg_temp.service(1);
select throws_ok($$ insert into storage.objects (bucket_id,name) values ('documents',
  pg_temp.folder()||repeat('c',32)||'.signed.pdf') $$,'23514',null,'no late uploads after case preparation');
select throws_ok($$ select pg_temp.attach(74,1,rev=>72) $$,'WAC01',null,'case preparation blocks publication');
select pg_temp.member(1);
delete from public.work_accident_cases where id=pg_temp.key(70);
reset role;
select is((select reason from private.file_backup_retirements join private.file_backup_versions using(version_id)
  where source_id=pg_temp.key(72)::text),'deleted','deleting the case retires the attachment');

select * from finish();
rollback;
