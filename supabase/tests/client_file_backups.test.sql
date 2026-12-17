begin;
select no_plan();

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'owner@test'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'other@test'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'admin@test'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'colleague@test');
insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Org A'),
  ('22222222-0000-4000-8000-000000000002', 'Org B');
insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000002', 'owner'),
  ('aaaaaaaa-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', 'specialist');
insert into public.clients (id, organization_id, legal_name, cui, stage) values
  ('cccccccc-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Client A', '1590082', 'client');
insert into public.employees (id, organization_id, client_id, last_name, first_name, job_title, hired_at)
select 'eeeeeeee-0000-4000-8000-000000000001', organization_id, id, 'Popescu', 'Ana', 'Sudor', '2020-03-01'
from public.clients;

create function pg_temp.member(n int) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('role', 'authenticated',
      'sub', 'aaaaaaaa-0000-4000-8000-00000000000' || n, 'aal', 'aal2',
      'app_metadata', case when n = 3 then '{"role":"admin"}'::json else '{}'::json end)::text, true);
$$;
create function pg_temp.service(n int default 1) returns void language sql as $$
  select set_config('role', 'service_role', true),
    set_config('request.jwt.claims', '{"role":"service_role"}', true),
    set_config('request.headers', json_build_object('x-audit-actor',
      'aaaaaaaa-0000-4000-8000-00000000000' || n, 'x-audit-aal', 'aal2')::text, true);
$$;
create function pg_temp.reserve(n int) returns void language sql as $$
  insert into public.client_files (id, organization_id, client_id, employee_id, name, original_file_name,
    mime_type, size_bytes, sha256, owners_only)
  values (('f0000000-0000-4000-8000-00000000000' || n)::uuid, '11111111-0000-4000-8000-000000000001',
    'cccccccc-0000-4000-8000-000000000001', case when n = 2 then 'eeeeeeee-0000-4000-8000-000000000001'::uuid end,
    'Scan', 'scan.jpg', 'image/jpeg', 200, repeat('a',64), n = 3);
$$;
create function pg_temp.publish(n int, digest text default repeat('a',64), bytes integer default 200)
returns uuid language sql as $$
  select backup_version_id from public.publish_client_file(
    '11111111-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001',
    ('f0000000-0000-4000-8000-00000000000' || n)::uuid, 'aaaaaaaa-0000-4000-8000-000000000001',
    ('d0000000-0000-4000-8000-00000000000' || n)::uuid,
    '11111111-0000-4000-8000-000000000001/cccccccc-0000-4000-8000-000000000001/f0000000-0000-4000-8000-00000000000' || n || '.jpg',
    digest, bytes, 'image/jpeg');
$$;
create function pg_temp.remove(n int) returns table (path text) language sql as $$
  select remove_path from public.delete_client_file('cccccccc-0000-4000-8000-000000000001',
    ('f0000000-0000-4000-8000-00000000000' || n)::uuid);
$$;

select pg_temp.member(1);
select pg_temp.reserve(1), pg_temp.reserve(2);
select throws_ok($$ select pg_temp.publish(1) $$, '42501', null, 'the uploader cannot publish');
select throws_ok($$ update public.client_files set ready_at = now() $$, '42501', null, 'nor set readiness directly');
select ok(not has_column_privilege('authenticated','public.client_files','ready_at','insert'),
  'a reservation cannot start ready');
select pg_temp.service();
select throws_ok($$ select pg_temp.publish(1) $$, '23514', null, 'no bytes, no publication');
reset role;
insert into storage.objects (id, bucket_id, name, metadata)
select replace(id::text,'f0000000','d0000000')::uuid, 'client-files', storage_path,
  '{"size":200,"mimetype":"image/jpeg"}'::jsonb from public.client_files;

select pg_temp.member(1);
select is_empty($$ select from public.client_files $$, 'pending uploads cannot be listed or counted');
select is_empty($$ select from storage.objects $$, 'pending bytes cannot be read or signed');
select is_empty($$ select from pg_temp.remove(2) $$, 'a pending upload is not a member deletion target');

select pg_temp.service();
select is(pg_temp.publish(1), null::uuid, 'disabled publication returns no version');
select pg_temp.member(1);
select is((select count(*) from storage.objects), 1::bigint, 'only the ready object is readable');
select ok((select path from pg_temp.remove(1)) like '%000001.jpg', 'disabled deletion releases the source');
reset role;
select is_empty($$ select from private.file_backup_versions $$, 'no disabled work');
select is_empty($$ select from private.deferred_file_removals $$, 'no disabled cleanup');

insert into private.file_backup_deployment values (true);
select pg_temp.service();
select throws_ok($$ select pg_temp.publish(2,repeat('b',64)) $$, '42501', null, 'reject a forged digest');
select throws_ok($$ select pg_temp.publish(2,repeat('a',64),201) $$, '42501', null, 'reject a forged length');
select pg_temp.service(2);
select throws_ok($$ select pg_temp.publish(2) $$, '42501', null, 'a foreign actor cannot publish');
reset role;
update public.employees set archived_at = now();
select pg_temp.service();
select throws_ok($$ select pg_temp.publish(2) $$, '42501', null, 'the employee must still be active');
reset role;
update public.employees set archived_at = null;
update public.clients set archived_at = now();
select pg_temp.service();
select throws_ok($$ select pg_temp.publish(2) $$, 'CLA01', null, 'archiving wins against publication');
reset role;
update public.clients set archived_at = null;
alter table private.file_backup_versions add constraint refuse_upload check (false);
select pg_temp.service();
select throws_ok($$ select pg_temp.publish(2) $$, '23514', null, 'failed registration aborts publication');
reset role;
alter table private.file_backup_versions drop constraint refuse_upload;
select is_empty($$ select from public.client_files where ready_at is not null $$, 'no rejected upload is ready');
select is_empty($$ select from private.file_backup_versions $$, 'no rejected version');
select pg_temp.service();
select pg_temp.publish(2) as version_id \gset
select is(pg_temp.publish(2), :'version_id'::uuid, 'an exact replay returns the same version');
select is_empty($$ delete from public.client_files where ready_at is null returning id $$,
  'cleanup after a lost response cannot win against publication');
reset role;
select results_eq(
  $$ select organization_id, source_id, revision, path, sha256, size_bytes, content_type
     from private.file_backup_versions where file_role = 'client-file' $$,
  $$ select organization_id, id::text, 1, storage_path, sha256, size_bytes::bigint, mime_type from public.client_files $$,
  'one obligation for the exact employee upload');

select pg_temp.member(2);
select is_empty($$ select from public.client_files $$, 'a foreign owner cannot see the row');
select is_empty($$ select from storage.objects $$, 'a foreign owner cannot read the object');
select is_empty($$ select from pg_temp.remove(2) $$, 'a foreign owner cannot delete the file');
select pg_temp.member(4);
select is_empty($$ select from pg_temp.remove(2) $$, 'a colleague cannot delete the file');
select pg_temp.member(1);
select set_config('storage.allow_delete_query', 'true', true);
select is_empty($$ delete from storage.objects where bucket_id = 'client-files' returning id $$,
  'even the owner cannot remove a published source directly');
select is_empty($$ update storage.objects set metadata = '{}' where bucket_id = 'client-files' returning id $$,
  'nor replace it');
reset role;
savepoint direct_delete;
select pg_temp.member(1);
delete from public.client_files where id = 'f0000000-0000-4000-8000-000000000002';
reset role;
select is((select count(*) from private.file_backup_retirements where reason = 'deleted'), 1::bigint,
  'a direct member deletion retires the published upload');
select is((select count(*) from private.deferred_file_removals), 1::bigint,
  'a direct member deletion also defers the held source');
rollback to direct_delete;

alter table private.deferred_file_removals add constraint refuse_cleanup check (false);
select pg_temp.member(1);
select throws_ok($$ select from pg_temp.remove(2) $$, '23514', null, 'failed deferral aborts deletion');
select is((select count(*) from storage.objects), 1::bigint, 'rollback preserves access');
reset role;
select is_empty($$ select from private.file_backup_retirements $$, 'rollback preserves the live version');
alter table private.deferred_file_removals drop constraint refuse_cleanup;
select pg_temp.member(1);
select results_eq($$ select * from pg_temp.remove(2) $$, $$ values (null::text) $$,
  'deletion before verification releases no path');
select is_empty($$ select from pg_temp.remove(2) $$, 'a repeated delete authorizes no cleanup');
select is_empty($$ select from storage.objects $$, 'the deleted source is unreadable by the owner');
select throws_ok($$ select pg_temp.reserve(2) $$, '23505', null, 'a retired ID cannot expose held bytes');
select pg_temp.service();
select throws_ok($$ select pg_temp.publish(2) $$, '42501', null, 'publication cannot resurrect a deleted source');
reset role;
select is((select reason from private.file_backup_retirements where version_id = :'version_id'), 'deleted',
  'retirement follows the original version');
select is((select count(*) from private.deferred_file_removals join private.file_backup_versions using (bucket,path)),
  1::bigint, 'one exact removal waits for verification');
grant file_backup_copier to postgres;
set local role file_backup_copier;
select claim_token from public.claim_file_backup(:'version_id') \gset
select count(*) as visible from storage.objects \gset
reset role;
select is(:visible, 1, 'a lease still reaches the deleted employee upload');

insert into public.impersonations (admin_user_id, target_user_id, reason)
values ('aaaaaaaa-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','Support');
select pg_temp.member(3);
select pg_temp.reserve(3);
reset role;
insert into storage.objects (id, bucket_id, name, metadata)
select 'd0000000-0000-4000-8000-000000000003', 'client-files', storage_path,
  '{"size":200,"mimetype":"image/jpeg"}'::jsonb from public.client_files;
select pg_temp.service(3);
select pg_temp.publish(3) as private_version \gset
reset role;
select results_eq(
  $$ select actor_id, impersonating_user_id from audit.events where table_name = 'client_files'
     and action = 'update' and row_id = 'f0000000-0000-4000-8000-000000000003' and source = 'api' $$,
  $$ values ('aaaaaaaa-0000-4000-8000-000000000003'::uuid,'aaaaaaaa-0000-4000-8000-000000000001'::uuid) $$,
  'publication audits the admin and impersonated owner');
select ok(public.complete_file_backup(:'private_version',claim_token),'the owner file verifies')
from public.claim_file_backup(:'private_version');
select pg_temp.member(4);
select is_empty($$ select from storage.objects $$, 'owner-only bytes stay private');
select pg_temp.member(1);
select results_eq($$ select * from pg_temp.remove(3) $$, $$ values (null::text) $$,
  'a verified file also waits for its retirement marker');
reset role;
select is((select count(*) from private.deferred_file_removals where path like '%000003.jpg'), 1::bigint,
  'its removal survives a lost API request');

select * from finish();
rollback;
