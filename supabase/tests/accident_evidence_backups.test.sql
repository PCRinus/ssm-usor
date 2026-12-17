begin;
select no_plan();

create function pg_temp.key(n int) returns uuid language sql immutable as $$
  select ('a7e00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.member(n int) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', pg_temp.key(n), 'role', 'authenticated',
      'aal', 'aal2', 'app_metadata', case when n = 4 then '{"role":"admin"}'::json else '{}'::json end)::text, true);
$$;
create function pg_temp.service(n int default 2) returns void language sql as $$
  select set_config('role', 'service_role', true),
    set_config('request.jwt.claims', '{"role":"service_role"}', true),
    set_config('request.headers', json_build_object('x-audit-actor', pg_temp.key(n), 'x-audit-aal', 'aal2')::text, true);
$$;

insert into auth.users (id, email) select pg_temp.key(n), 'evidence-' || n || '@example.test'
from generate_series(1, 4) n;
insert into public.organizations (id, name) values (pg_temp.key(10), 'Consult'), (pg_temp.key(11), 'Other');
insert into public.organization_members (user_id, organization_id, role) values
  (pg_temp.key(1), pg_temp.key(10), 'owner'), (pg_temp.key(2), pg_temp.key(10), 'specialist'),
  (pg_temp.key(3), pg_temp.key(11), 'owner');
insert into public.clients (id, organization_id, legal_name, cui, stage)
values (pg_temp.key(20), pg_temp.key(10), 'Rapid Livrări S.R.L.', '1590082', 'client');
insert into public.work_accident_cases
  (id, organization_id, client_id, kind, occurred_at, outside_company_name, outside_address, description, suggested_route, start)
select pg_temp.key(n), pg_temp.key(10), pg_temp.key(20), 'accident', now() - interval '40 days',
  'Rapid Livrări', 'Cluj-Napoca', 'Cădere la rampă.', 'commission', 'event'
from generate_series(30, 32) n;

create function pg_temp.reserve(n int, replaces int default null, accident int default 30)
returns void language sql as $$
  insert into public.work_accident_evidence_files
    (id, organization_id, client_id, case_id, replaces_id, original_file_name, explanation, mime_type, sha256, size_bytes)
  values (pg_temp.key(n), pg_temp.key(10), pg_temp.key(20), pg_temp.key(accident), pg_temp.key(replaces),
    'Act.pdf', 'Rampa', 'application/pdf', repeat('a',64), 8);
$$;
create function pg_temp.store(n int) returns void language sql as $$
  insert into storage.objects (id, bucket_id, name, metadata)
  select pg_temp.key(n + 100), 'client-files', storage_path, '{"size":8,"mimetype":"application/pdf"}'::jsonb
  from public.work_accident_evidence_files where id = pg_temp.key(n);
$$;
create function pg_temp.publish(n int, member_id int default 2, digest text default repeat('a',64),
  object_id int default null) returns uuid language sql as $$
  select backup_version_id from public.work_accident_evidence_files f
  cross join lateral public.publish_work_accident_evidence(
    f.organization_id, f.client_id, f.case_id, f.id, pg_temp.key(member_id), pg_temp.key(coalesce(object_id,n + 100)),
    f.storage_path, digest, f.size_bytes, f.mime_type, f.replaces_id
  ) where f.id = pg_temp.key(n);
$$;
create function pg_temp.remove(n int, pending_only boolean default false) returns text[] language sql as $$
  select public.delete_work_accident_evidence(pg_temp.key(20), pg_temp.key(30), pg_temp.key(n), pending_only);
$$;
create function pg_temp.path(n int) returns text language sql as $$
  select storage_path from public.work_accident_evidence_files where id = pg_temp.key(n);
$$;

select pg_temp.member(2);
select pg_temp.reserve(40);
select pg_temp.path(40) as first_path \gset
select throws_ok($$ select pg_temp.publish(40) $$, '42501', null, 'the uploader cannot publish');
select throws_ok($$ update public.work_accident_evidence_files set ready_at = now() $$, '42501', null,
  'a member cannot declare an upload ready');
select throws_ok($$ update public.work_accident_evidence_files set deleting_at = now() $$, '42501', null,
  'a member cannot strand a file in deletion');
select throws_ok($$ select pg_temp.store(40) $$, '42501', null, 'a member cannot supply unchecked bytes');
select pg_temp.service();
select throws_ok($$ select pg_temp.publish(40) $$, 'WAC04', null, 'publication requires the uploaded object');
reset role;
select pg_temp.store(40);
select pg_temp.member(2);
select is_empty($$ select from storage.objects $$, 'a pending upload cannot be read');
select pg_temp.service();
select is(pg_temp.publish(40), null::uuid, 'disabled publication returns no version');
select pg_temp.member(2);
select is(pg_temp.remove(40), array[:'first_path'], 'disabled deletion releases the exact object');
reset role;
savepoint disabled_deletions;
select pg_temp.member(2);
select pg_temp.reserve(46,null,31);
select pg_temp.reserve(47,null,32);
select pg_temp.path(46) as disabled_case_path \gset
select pg_temp.path(47) as disabled_client_path \gset
reset role;
select pg_temp.store(46), pg_temp.store(47);
select pg_temp.service();
select pg_temp.publish(46), pg_temp.publish(47);
select pg_temp.member(1);
select count(*) from public.prepare_work_accident_delete(pg_temp.key(20),pg_temp.key(31));
select is(public.delete_work_accident_evidence(pg_temp.key(20),pg_temp.key(31)), array[:'disabled_case_path'],
  'disabled case deletion releases the published object');
delete from public.work_accident_cases where id = pg_temp.key(31);
update public.clients set archived_at = now();
select pg_temp.service(1);
select ok(:'disabled_client_path' = any(array(select path from public.delete_archived_client(pg_temp.key(10),pg_temp.key(20))
  where bucket = 'client-files')), 'disabled archived deletion releases the published object');
reset role;
select is_empty($$ select from private.file_backup_versions $$, 'disabled mode records no work');
select is_empty($$ select from private.deferred_file_removals $$, 'disabled mode defers nothing');

rollback to disabled_deletions;
insert into private.file_backup_deployment values (true);
select pg_temp.member(2);
select pg_temp.reserve(41);
select pg_temp.path(41) as held_path \gset
reset role;
select pg_temp.store(41);
savepoint membership_lost;
delete from public.organization_members where user_id = pg_temp.key(2);
select pg_temp.service();
select throws_ok($$ select pg_temp.publish(41) $$, '42501', null, 'a former member cannot finish an upload');
rollback to membership_lost;
select pg_temp.service(1);
select throws_ok($$ select pg_temp.publish(41) $$, '42501', null, 'the audited actor must match the member');
select throws_ok($$ select pg_temp.publish(41,1) $$, 'WAC04', null, 'another member cannot publish this reservation');
select pg_temp.service(3);
select throws_ok($$ select pg_temp.publish(41,3) $$, '42501', null, 'a foreign owner cannot publish');
select pg_temp.service();
select throws_ok($$ select pg_temp.publish(41,2,repeat('b',64)) $$, 'WAC04', null, 'digest must match');
select throws_ok($$ select pg_temp.publish(41,object_id => 140) $$, 'WAC04', null, 'object ID must match');
reset role;
update storage.objects set metadata = '{"size":7,"mimetype":"application/pdf"}' where id = pg_temp.key(141);
select pg_temp.service();
select throws_ok($$ select pg_temp.publish(41) $$, 'WAC04', null, 'stored length must match');
reset role;
update storage.objects set metadata = '{"size":8,"mimetype":"application/pdf"}' where id = pg_temp.key(141);
update public.clients set archived_at = now();
select pg_temp.service();
select throws_ok($$ select pg_temp.publish(41) $$, 'CLA01', null, 'archive wins against publication');
select pg_temp.member(2);
select throws_ok($$ select pg_temp.remove(41) $$, 'CLA01', null, 'archive blocks member deletion');
select pg_temp.member(1);
update public.clients set archived_at = null;
reset role;
select set_config('request.jwt.claims', '', true);
update public.work_accident_cases set ending = 'not_work_accident', closed_at = now() where id = pg_temp.key(30);
select pg_temp.service();
select throws_ok($$ select pg_temp.publish(41) $$, 'WAC01', null, 'a closed case cannot publish');
reset role;
update public.work_accident_cases set ending = 'none', closed_at = null where id = pg_temp.key(30);
alter table private.file_backup_versions add constraint refuse_registration check (false);
select pg_temp.service();
select throws_ok($$ select pg_temp.publish(41) $$, '23514', null, 'registration failure aborts publication');
reset role;
alter table private.file_backup_versions drop constraint refuse_registration;
select is_empty($$ select from public.work_accident_evidence_files where ready_at is not null $$, 'no partial publication');
select is_empty($$ select from private.file_backup_versions $$, 'no rejected version');
select pg_temp.service();
select pg_temp.publish(41) as original \gset
select is(pg_temp.publish(41), :'original'::uuid, 'replay returns the same version');
select pg_temp.member(2);
select is(pg_temp.remove(41,true), '{}'::text[], 'lost publication response cannot release a committed object');
select pg_temp.reserve(42,41);
select pg_temp.path(42) as replacement_path \gset
reset role;
select pg_temp.store(42);
select pg_temp.service();
select pg_temp.publish(42) as replacement \gset
reset role;
select results_eq(
  $$ select organization_id, source_id, revision, path, sha256, size_bytes, content_type
     from private.file_backup_versions where file_role = 'accident-evidence' order by source_id $$,
  $$ select organization_id, id::text, 1, storage_path, sha256, size_bytes::bigint, mime_type
     from public.work_accident_evidence_files order by id $$,
  'original and replacement have separate obligations for their exact bytes');
select is_empty($$ select from private.file_backup_retirements $$, 'replacement keeps the original live');
select pg_temp.member(3);
select is_empty($$ select from storage.objects $$, 'a foreign owner cannot read the objects');
select throws_ok($$ select pg_temp.remove(41) $$, 'P0002', null, 'a foreign owner cannot delete evidence');
select pg_temp.member(2);
select set_config('storage.allow_delete_query', 'true', true);
select is_empty($$ delete from storage.objects where bucket_id = 'client-files' returning id $$, 'no direct removal');
select is_empty($$ update storage.objects set metadata = '{}' returning id $$, 'no direct replacement');
select is((select count(*) from storage.objects), 2::bigint, 'both published versions are readable');
reset role;
savepoint concurrent_verification;
create function pg_temp.verify_during_delete() returns trigger language plpgsql as $$
begin
  perform public.complete_file_backup(v.version_id, c.claim_token)
  from private.file_backup_versions v
  cross join lateral public.claim_file_backup(v.version_id) c
  where v.path = old.storage_path;
  return old;
end;
$$;
create trigger verify_during_delete before delete on public.work_accident_evidence_files
  for each row execute function pg_temp.verify_during_delete();
select pg_temp.member(2);
select is(pg_temp.remove(41), '{}'::text[], 'verification during deletion cannot release the path');
reset role;
select is((select path from private.deferred_file_removals), :'held_path', 'the verified source is queued');
rollback to concurrent_verification;

savepoint marker_missing;
delete from private.file_backup_deployment;
select pg_temp.member(2);
select is(pg_temp.remove(41), '{}'::text[], 'a restored database still withholds an unverified source');
reset role;
select is_empty($$ select from private.deferred_file_removals $$, 'a restored database queues no cleanup');
rollback to marker_missing;
alter table private.deferred_file_removals add constraint refuse_cleanup check (false);
select pg_temp.member(2);
select throws_ok($$ select pg_temp.remove(41) $$, '23514', null, 'failed deferral rolls back deletion');
reset role;
alter table private.deferred_file_removals drop constraint refuse_cleanup;
select is_empty($$ select from private.file_backup_retirements $$, 'rollback preserves both versions');
select pg_temp.member(2);
select is(pg_temp.remove(41), '{}'::text[], 'an unclaimed pending version withholds its path');
select is(pg_temp.remove(41), '{}'::text[], 'retry cannot release a held path');
select is(pg_temp.path(41), null::text, 'the public row is gone');
select is((select count(*) from storage.objects), 1::bigint, 'only the replacement remains accessible');
reset role;
select is((select reason from private.file_backup_retirements where version_id = :'original'), 'deleted',
  'individual deletion retires the original');
select is((select path from private.deferred_file_removals), :'held_path', 'the original removal is deferred once');
grant file_backup_copier to postgres;
set local role file_backup_copier;
select claim_token from public.claim_file_backup(:'original') \gset
select count(*) as visible from storage.objects where name = :'held_path' \gset
reset role;
select is(:visible, 1, 'a later claim can still read the deleted source');
select ok(public.complete_file_backup(:'replacement',claim_token),'the replacement verifies')
from public.claim_file_backup(:'replacement');
select pg_temp.member(2);
select is(pg_temp.remove(42), '{}'::text[], 'a verified source waits in the queue');
reset role;
set local session_replication_role = replica;
delete from storage.objects where name = :'replacement_path';
set local session_replication_role = origin;
select pg_temp.member(2);
select throws_ok($$ select pg_temp.reserve(42) $$, '23505', null, 'retired IDs stay unavailable after object removal');
select pg_temp.reserve(43);
select pg_temp.reserve(44);
select pg_temp.path(44) as pending_path \gset
reset role;
select pg_temp.store(43);
select pg_temp.service();
select pg_temp.publish(43) as case_version \gset
select pg_temp.member(1);
select throws_ok($$ select pg_temp.remove(null) $$, '42501', null, 'bulk deletion requires preparation');
select count(*) from public.prepare_work_accident_delete(pg_temp.key(20),pg_temp.key(30));
select pg_temp.member(2);
select throws_ok($$ select pg_temp.remove(null) $$, '42501', null, 'only the owner can finish a case deletion');
select pg_temp.member(1);
select is(pg_temp.remove(null), array[:'pending_path'], 'case deletion releases only unheld paths');
select is_empty($$ select from public.work_accident_evidence_files $$, 'no rows block case deletion');
delete from public.work_accident_cases where id = pg_temp.key(30);
reset role;
select is((select count(*) from private.file_backup_retirements where version_id = :'case_version'), 1::bigint,
  'case deletion retires the published evidence');
select is((select count(*) from private.deferred_file_removals), 3::bigint, 'case deletion holds unclaimed bytes');

insert into public.impersonations (admin_user_id, target_user_id, reason) values (pg_temp.key(4),pg_temp.key(2),'Support');
select pg_temp.member(4);
select pg_temp.reserve(45,null,31);
reset role;
select pg_temp.store(45);
select pg_temp.service(4);
select pg_temp.publish(45) as archived_version \gset
reset role;
select results_eq(
  $$ select actor_id, impersonating_user_id from audit.events where table_name = 'work_accident_evidence_files'
     and action = 'update' and row_id = pg_temp.key(45) and source = 'api' $$,
  $$ values (pg_temp.key(4),pg_temp.key(2)) $$, 'publication audits the admin and impersonated specialist');
update public.clients set archived_at = now();
select is_empty($$ select from public.delete_archived_client(pg_temp.key(10),pg_temp.key(20))
  where path like '%' || pg_temp.key(45)::text $$, 'archived client deletion withholds pending evidence');
select is((select reason from private.file_backup_retirements where version_id = :'archived_version'), 'deleted',
  'archived client deletion retires the evidence');
select is((select count(*) from private.deferred_file_removals), 4::bigint, 'archived deletion also defers the exact path');
select is_empty($$ select from public.work_accident_evidence_files $$, 'the archived evidence is gone');

select * from finish();
rollback;
