begin;
select no_plan();

create function pg_temp.key(n int) returns uuid language sql immutable as $$
  select ('e0e0e0e0-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.member(n int) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', pg_temp.key(n), 'role', 'authenticated')::text, true);
$$;
create function pg_temp.service(n int default 1, aal text default 'aal2') returns void language sql as $$
  select set_config('role', 'service_role', true),
    set_config('request.jwt.claims', '{"role":"service_role"}', true),
    set_config('request.headers', json_build_object('x-audit-actor', pg_temp.key(n), 'x-audit-aal', aal)::text, true);
$$;

insert into auth.users (id, email) select pg_temp.key(n), 'poster-' || n || '@example.test'
from generate_series(1, 3) n;
insert into public.organizations (id, name) values (pg_temp.key(10), 'Org A'), (pg_temp.key(11), 'Org B');
insert into public.organization_members (user_id, organization_id, role) values
  (pg_temp.key(1), pg_temp.key(10), 'specialist'), (pg_temp.key(2), pg_temp.key(11), 'owner');
insert into public.impersonations (admin_user_id, target_user_id, reason)
values (pg_temp.key(3), pg_temp.key(1), 'Test');
insert into public.clients (id, organization_id, legal_name, cui, stage) values
  (pg_temp.key(20), pg_temp.key(10), 'Atelier', '1590082', 'client'),
  (pg_temp.key(21), pg_temp.key(10), 'Hotel', '22', 'client');
insert into public.client_workplaces (id, organization_id, client_id, name, kind) values
  (pg_temp.key(30), pg_temp.key(10), pg_temp.key(20), 'Atelier', 'fixed_space'),
  (pg_temp.key(31), pg_temp.key(10), pg_temp.key(20), 'Șantier', 'mobile_site');

create function pg_temp.poster(n int, plan_id int default 40) returns text language sql immutable as $$
  select pg_temp.key(10) || '/' || pg_temp.key(20) || '/evacuation-plans/' || pg_temp.key(30)
    || '/' || pg_temp.key(plan_id) || '/' || pg_temp.key(n) || '.pdf';
$$;
create function pg_temp.store(n int, mime text default 'application/pdf', plan_id int default 40)
returns void language sql as $$
  insert into storage.objects (id, bucket_id, name, metadata)
  values (pg_temp.key(n), 'documents', pg_temp.poster(n,plan_id), jsonb_build_object('size',8,'mimetype',mime));
$$;
create function pg_temp.save(n int, expected int default 0, previous int default null,
  member_id int default 1, client int default 20, workplace int default 30, plan_id int default 40,
  object_id int default null, bytes int default 8, digest text default repeat('a',64))
returns table(version integer, backup_version_id uuid, remove_path text) language sql as $$
  select version, backup_version_id, remove_path from public.publish_evacuation_plan(
    pg_temp.key(10), pg_temp.key(client), pg_temp.key(workplace), pg_temp.key(plan_id), pg_temp.key(member_id),
    expected, '{"version":1,"meta":{"levelTitle":"Parter","paperFormat":"A4"},"postingPoints":[]}',
    jsonb_build_object('id', pg_temp.key(coalesce(object_id,n)), 'path', pg_temp.poster(n,plan_id),
      'size', bytes, 'sha256', digest), pg_temp.poster(previous,plan_id));
$$;
create function pg_temp.remove(expected int, previous int) returns text language sql as $$
  select remove_path from public.remove_evacuation_plan(pg_temp.key(10), pg_temp.key(20), pg_temp.key(30),
    pg_temp.key(40), pg_temp.key(1), expected, pg_temp.poster(previous));
$$;

select set_config('storage.allow_delete_query', 'true', true);
select is_empty($$ select from information_schema.column_privileges
  where table_name = 'client_evacuation_plans' and grantee in ('authenticated','service_role')
    and privilege_type in ('INSERT','UPDATE') $$, 'no direct writes bypass publication');
select pg_temp.member(1);
select throws_ok($$ select pg_temp.save(50) $$, '42501', null, 'members cannot register a PDF directly');
select throws_ok($$ select pg_temp.remove(1,50) $$, '42501', null, 'members cannot call privileged deletion');
select throws_ok($$ delete from public.client_evacuation_plans $$, '42501', null, 'no direct deletion');
select throws_ok($$ select pg_temp.store(50) $$, '42501', null, 'members cannot upload unchecked bytes');
reset role;
select pg_temp.store(50), pg_temp.store(51), pg_temp.store(52,'image/png'), pg_temp.store(53), pg_temp.store(54);
select pg_temp.member(1);
select is_empty($$ select from storage.objects where bucket_id = 'documents' $$, 'candidates are private');

savepoint disabled;
select pg_temp.service();
select results_eq($$ select * from pg_temp.save(50) $$, $$ values (1,null::uuid,null::text) $$,
  'a specialist can save without recording');
select results_eq($$ select * from pg_temp.save(51,1,50) $$, $$ values (2,null::uuid,pg_temp.poster(50)) $$,
  'disabled saves advance the version and release the old PDF');
select is(pg_temp.remove(2,51), pg_temp.poster(51), 'disabled deletion releases the current PDF');
select throws_ok($$ select pg_temp.save(53) $$, 'EVP01', null, 'a late create cannot revive a deleted plan');
reset role;
select is_empty($$ select from private.file_backup_versions $$, 'no disabled obligations');
select is_empty($$ select from private.deferred_file_removals $$, 'no disabled cleanup work');
rollback to disabled;
reset role;
insert into private.file_backup_deployment values(true);
select pg_temp.service(2);
select throws_ok($$ select pg_temp.save(50) $$, '42501', null, 'actor must match the effective member');
select throws_ok($$ select pg_temp.save(50,member_id=>2) $$, '42501', null, 'foreign member cannot publish');
select pg_temp.service(3,'aal1');
select throws_ok($$ select pg_temp.save(50) $$, '42501', null, 'impersonation requires the second factor');
select pg_temp.service(1);
select throws_ok($$ select pg_temp.save(50,client=>21) $$, 'EVP01', null, 'the workplace must belong to the client');
select throws_ok($$ select pg_temp.save(50,workplace=>31) $$, 'EVP01', null, 'mobile sites cannot receive posters');
select throws_ok($$ select pg_temp.save(55) $$, 'EVP02', null, 'missing object');
select throws_ok($$ select pg_temp.save(50,object_id=>51) $$, 'EVP02', null, 'wrong object ID');
select throws_ok($$ select pg_temp.save(50,bytes=>9) $$, 'EVP02', null, 'wrong size');
select throws_ok($$ select pg_temp.save(52) $$, 'EVP02', null, 'wrong MIME type');
select throws_ok($$ select pg_temp.save(50,digest=>null) $$, 'EVP02', null, 'missing digest');
reset role;
select is_empty($$ select from private.file_backup_versions $$, 'failed writes incur no obligations');
select pg_temp.store(56,plan_id=>41);
select pg_temp.service();
select throws_ok($$ select public.publish_evacuation_plan(pg_temp.key(10), pg_temp.key(20), pg_temp.key(30),
  pg_temp.key(40), pg_temp.key(1), 0, '{"version":1,"meta":{"levelTitle":"Parter","paperFormat":"A4"},"postingPoints":[]}',
  jsonb_build_object('id',pg_temp.key(56),'path',pg_temp.poster(56,41),'size',8,'sha256',repeat('a',64))) $$,
  '23514', null, 'the object must be in the exact plan folder');
reset role;
delete from storage.objects where id = pg_temp.key(56);
select pg_temp.service(3);
select ok((select backup_version_id is not null from pg_temp.save(50)), 'an impersonated save gets a backup ID');
select pg_temp.service();
select throws_ok($$ select pg_temp.save(51) $$, 'EVP01', null, 'a second create cannot replace it');
select throws_ok($$ select pg_temp.save(50,1,50) $$, 'EVP02', null, 'a new save requires a fresh object');
select throws_ok($$ select pg_temp.save(51,1,53) $$, 'EVP01', null, 'replacement checks the preceding path');
select results_eq($$ select version,remove_path from pg_temp.save(51,1,50) $$,
  $$ values (2,null::text) $$, 'an identical second save holds the first PDF');
select throws_ok($$ select pg_temp.save(53,1,50) $$, 'EVP01', null, 'a lost race cannot publish');
select throws_ok($$ select pg_temp.save(50,2,51) $$, 'EVP02', null, 'a retired path cannot become current again');
select throws_ok($$ select pg_temp.remove(1,50) $$, 'EVP01', null, 'a stale delete misses');
reset role;
select results_eq($$ select revision,path,sha256,size_bytes,content_type from private.file_backup_versions
  where file_role = 'evacuation-plan' and source_id = pg_temp.key(40)::text order by revision $$,
  $$ select n,pg_temp.poster(49+n),repeat('a',64),8::bigint,'application/pdf' from generate_series(1,2) n $$,
  'only the two commits have obligations');
select is_empty($$ delete from storage.objects where name = pg_temp.poster(50) returning id $$,
  'a privileged delete cannot lose the previous source');
select throws_ok($$ update storage.objects set metadata = '{}' where name = pg_temp.poster(51) $$,
  '23514', 'document_backup_pending', 'a privileged overwrite cannot lose the current source');

select pg_temp.member(2);
select is_empty($$ select from public.client_evacuation_plans $$, 'other organizations cannot read plans');
select is_empty($$ select from storage.objects where bucket_id = 'documents' $$, 'nor read their files');
select pg_temp.member(1);
select results_eq($$ select version,level_title,paper_format,posting_points,pdf_path,pdf_sha256 from public.client_evacuation_plans $$,
  $$ values (2,'Parter','A4',0,pg_temp.poster(51),repeat('a',64)) $$, 'the current scene and PDF stay together');
select results_eq($$ select name from storage.objects where bucket_id = 'documents' $$,
  $$ select pg_temp.poster(51) $$, 'only the published PDF is visible');
select is_empty($$ delete from storage.objects where bucket_id = 'documents' returning name $$,
  'direct Storage cleanup cannot delete any plan PDF');
select is_empty($$ update storage.objects set name = 'other' where bucket_id = 'documents' returning name $$,
  'direct Storage mutation cannot move a plan PDF');

savepoint registration;
reset role;
select private.register_file_backup(pg_temp.key(10), 'evacuation-plan', pg_temp.key(40)::text, 3,
  pg_temp.poster(54), repeat('b',64), 8, 'application/pdf');
select pg_temp.service();
select throws_ok($$ select pg_temp.save(53,2,51) $$, 'P0001', 'file_backup_version_mismatch',
  'conflicting registration fails the entire save');
reset role;
select is((select version from public.client_evacuation_plans), 2, 'the current version survives a ledger failure');
select is((select count(*) from private.file_backup_retirements),1::bigint,'retirement rolls back with publication');
rollback to registration;

savepoint verified;
reset role;
update private.file_backup_versions set verified_at = clock_timestamp() where revision = 2;
select pg_temp.service();
select is(pg_temp.remove(2,51),null::text,'a verified version also waits for its retirement marker');
reset role;
select is((select count(*) from private.deferred_file_removals where path = pg_temp.poster(51)),1::bigint,
  'the verified version is queued');
rollback to verified;

savepoint explicit;
select pg_temp.service(2);
select throws_ok($$ select pg_temp.remove(2,51) $$, '42501', null, 'foreign deletion is refused');
select pg_temp.service();
select is(pg_temp.remove(2,51), null::text, 'explicit deletion holds the current PDF');
select throws_ok($$ select pg_temp.save(53) $$, 'EVP01', null, 'a deleted ID cannot restart at revision one');
select pg_temp.member(1);
select is_empty($$ select from storage.objects where bucket_id = 'documents' $$, 'deletion hides held PDFs');
reset role;
select results_eq($$ select revision,reason from private.file_backup_versions join private.file_backup_retirements using (version_id) order by revision $$,
  $$ values (1,'replaced'),(2,'deleted') $$, 'later deletion preserves the replacement event');
select is((select count(*) from private.deferred_file_removals),2::bigint,'both removals wait for verification');
rollback to explicit;

savepoint cascade;
reset role;
delete from public.client_workplaces where id = pg_temp.key(30);
select is((select count(*) from private.file_backup_retirements where reason='deleted'),1::bigint,'workplace deletion retires the plan');
select is((select count(*) from private.deferred_file_removals),2::bigint,'workplace deletion defers cleanup');
rollback to cascade;

reset role;
update public.client_workplaces set archived_at = now() where id = pg_temp.key(30);
select pg_temp.service();
select throws_ok($$ select pg_temp.remove(2,51) $$, 'EVP01', null, 'archived workplaces keep their plans');
reset role;
update public.client_workplaces set archived_at = null where id = pg_temp.key(30);
update public.clients set archived_at = now() where id = pg_temp.key(20);
select pg_temp.service();
select throws_ok($$ select pg_temp.save(53,2,51) $$, 'EVP01', null, 'an archived client is read-only');
select throws_ok($$ select pg_temp.store(55) $$, 'EVP01', null, 'a late upload cannot repopulate the archived folder');
select pg_temp.member(1);
select results_eq($$ select p.version from public.client_evacuation_plans p join storage.objects o on o.name = p.pdf_path $$,
  $$ values (2) $$, 'the archived plan and PDF are still readable');
reset role;
select set_config('request.jwt.claims', '', true);
select results_eq($$ select path from public.delete_archived_client(pg_temp.key(10),pg_temp.key(20)) order by path $$,
  $$ select pg_temp.poster(n) from generate_series(52,54) n $$, 'permanent deletion releases only uncommitted uploads');
select is((select count(*) from private.file_backup_retirements where reason='deleted'),1::bigint,'permanent deletion retires the plan');
select is((select count(*) from private.deferred_file_removals),2::bigint,'permanent deletion holds both PDFs');
select * from finish();
rollback;
