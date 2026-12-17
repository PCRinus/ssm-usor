begin;
select no_plan();
select set_config('storage.allow_delete_query', 'true', true);

create function pg_temp.key(n int) returns uuid language sql immutable as $$
  select ('a7c00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.member(n int) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', pg_temp.key(n),
      'role', 'authenticated', 'aal', 'aal2')::text, true);
$$;
create function pg_temp.statement_path(n int, file text) returns text language sql immutable as $$
  select pg_temp.key(10) || '/' || pg_temp.key(20) || '/work-accidents/' || pg_temp.key(30)
    || '/statements/' || pg_temp.key(n) || '/' || file;
$$;
create function pg_temp.document_path(file text) returns text language sql immutable as $$
  select pg_temp.key(10) || '/' || pg_temp.key(20) || '/' || pg_temp.key(50) || '/' || file;
$$;

insert into auth.users (id, email) select pg_temp.key(n), 'case-' || n || '@example.test'
from generate_series(1, 3) n;
insert into public.organizations (id, name) values (pg_temp.key(10), 'Consult'), (pg_temp.key(11), 'Other');
insert into public.organization_members (user_id, organization_id, role) values
  (pg_temp.key(1), pg_temp.key(10), 'owner'), (pg_temp.key(2), pg_temp.key(10), 'specialist'),
  (pg_temp.key(3), pg_temp.key(11), 'owner');
insert into public.clients (id, organization_id, legal_name, cui, stage)
values (pg_temp.key(20), pg_temp.key(10), 'Rapid Livrări S.R.L.', '1590082', 'client');
insert into public.employees (id, organization_id, client_id, first_name, last_name, job_title, hired_at)
values (pg_temp.key(21), pg_temp.key(10), pg_temp.key(20), 'Ana', 'Dumitrescu', 'Curier', '2025-01-01');
insert into public.work_accident_cases
  (id, organization_id, client_id, kind, occurred_at, outside_company_name, outside_address, description, suggested_route, start)
values (pg_temp.key(30), pg_temp.key(10), pg_temp.key(20), 'accident', now(), 'Rapid Livrări',
  'Cluj-Napoca', 'Cădere la rampă.', 'commission', 'event');
insert into public.work_accident_statements (id, organization_id, client_id, case_id, employee_id, role)
values (pg_temp.key(40), pg_temp.key(10), pg_temp.key(20), pg_temp.key(30), pg_temp.key(21), 'witness');
insert into public.client_documents (id, organization_id, client_id, work_accident_case_id, type_key, title, document_group)
values (pg_temp.key(50), pg_temp.key(10), pg_temp.key(20), pg_temp.key(30), 'accident_dossier', 'Dosar', 'other');
insert into public.document_revisions (id, organization_id, document_id, revision, pdf_path)
values (pg_temp.key(60), pg_temp.key(10), pg_temp.key(50), 1, pg_temp.document_path('1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.pdf'));

insert into storage.objects (bucket_id, name) values
  ('work-accident-statements', pg_temp.statement_path(40, 'id-photo')),
  ('work-accident-statements', pg_temp.statement_path(40, 'paper-original-0123456789abcdef0123456789abcdef')),
  ('work-accident-statements', pg_temp.statement_path(40, 'typed-copy-12345678.pdf')),
  ('work-accident-statements', pg_temp.statement_path(41, 'signed-aaaaaaaa.pdf')),
  ('documents', pg_temp.document_path('1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.pdf')),
  ('documents', pg_temp.document_path('old/copy.pdf')),
  ('documents', pg_temp.document_path('verified.pdf')),
  ('documents', pg_temp.key(10) || '/' || pg_temp.key(20) || '/' || pg_temp.key(51) || '/1.pdf');

select ok(not has_function_privilege('anon', 'public.work_accident_objects_to_remove(uuid,uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.work_accident_objects_to_remove(uuid,uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.work_accident_folder_objects(public.work_accident_cases)', 'execute'),
  'only the member operation is exposed');
select pg_temp.member(1);
select throws_ok($$ select public.work_accident_objects_to_remove(pg_temp.key(20),pg_temp.key(30)) $$,
  '42501', null, 'the case must be prepared');
select throws_ok($$ delete from public.work_accident_statements where id = pg_temp.key(40) $$,
  'WAS02', null, 'direct statement deletion still requires an empty folder');
reset role;

savepoint disabled;
insert into storage.objects (bucket_id, name)
select 'documents', pg_temp.document_path('nested/' || n || '.pdf') from generate_series(1, 1001) n;
select pg_temp.member(1);
select count(*) from public.prepare_work_accident_delete(pg_temp.key(20), pg_temp.key(30));
select results_eq(
  $$ select cardinality(statement_paths), cardinality(document_paths)
     from public.work_accident_objects_to_remove(pg_temp.key(20), pg_temp.key(30)) $$,
  $$ values (4, 1004) $$, 'a single row includes every case object beyond the REST limit');
reset role;
delete from storage.objects;
select pg_temp.member(1);
delete from public.work_accident_cases where id = pg_temp.key(30);
reset role;
select is_empty($$ select from private.deferred_file_removals $$, 'disabled deletion defers nothing');
select is_empty($$ select from private.file_backup_retirements $$, 'disabled deletion retires nothing');
rollback to disabled;

insert into private.file_backup_deployment values (true);
insert into private.file_backup_versions
  (organization_id, file_role, source_id, revision, path, sha256, size_bytes, content_type, verified_at)
select pg_temp.key(10), role, pg_temp.key(source)::text, revision, path, repeat('a',64), 8, 'application/pdf',
  case when verified then now() end
from (values
  ('paper-original', 40, 1, pg_temp.statement_path(40, 'paper-original-0123456789abcdef0123456789abcdef'), false),
  ('typed-copy', 40, 1, pg_temp.statement_path(40, 'typed-copy-12345678.pdf'), false),
  ('signed', 40, 1, pg_temp.statement_path(40, 'signed-bbbbbbbb.pdf'), false),
  ('attested-original', 40, 1, pg_temp.statement_path(40, 'attested-original-cccccccc.pdf'), false),
  ('signed', 41, 1, pg_temp.statement_path(41, 'signed-aaaaaaaa.pdf'), false),
  ('draft-pdf', 60, 1, pg_temp.document_path('1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.pdf'), true),
  ('issued-pdf', 60, 1, pg_temp.document_path('1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.pdf'), false),
  ('signed-copy', 60, 1, pg_temp.document_path('old/copy.pdf'), false),
  ('signed-copy', 60, 2, pg_temp.document_path('verified.pdf'), true),
  ('client-file', 60, 1, pg_temp.document_path('verified.pdf'), false)
) v(role, source, revision, path, verified);
update private.file_backup_versions set claim_token = gen_random_uuid(), claim_until = now() - interval '1 minute'
where file_role = 'typed-copy';
insert into private.file_backup_retirements (version_id, reason, retired_at)
select version_id, 'replaced', now() from private.file_backup_versions where file_role = 'draft-pdf';

savepoint archived;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set constraints all immediate;
update public.clients set archived_at = now();
select is((select count(*) from public.delete_archived_client(pg_temp.key(10), pg_temp.key(20))
  where path in (pg_temp.statement_path(40, 'paper-original-0123456789abcdef0123456789abcdef'), pg_temp.document_path('1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.pdf'))),
  0::bigint, 'archived deletion also holds unverified statements and documents');
select is((select count(*) from private.file_backup_retirements where reason = 'deleted'), 7::bigint,
  'archived deletion retires statement and revision roles even when protection triggers are disabled');
rollback to archived;

select pg_temp.member(1);
select count(*) from public.prepare_work_accident_delete(pg_temp.key(20), pg_temp.key(30));
select pg_temp.member(2);
select throws_ok($$ select public.work_accident_objects_to_remove(pg_temp.key(20), pg_temp.key(30)) $$,
  '42501', null, 'a specialist cannot obtain the removal list');
select pg_temp.member(3);
select throws_ok($$ select public.work_accident_objects_to_remove(pg_temp.key(20), pg_temp.key(30)) $$,
  'P0002', null, 'another owner cannot obtain the removal list');
reset role;

savepoint archived_after_preparation;
update public.clients set archived_at = now();
select pg_temp.member(1);
select throws_ok($$ select public.work_accident_objects_to_remove(pg_temp.key(20), pg_temp.key(30)) $$,
  'P0002', null, 'archiving the client stops a prepared case removal');
rollback to archived_after_preparation;

savepoint restored;
delete from private.file_backup_deployment;
select pg_temp.member(1);
select results_eq(
  $$ select statement_paths, document_paths from public.work_accident_objects_to_remove(pg_temp.key(20), pg_temp.key(30)) $$,
  $$ values (array[pg_temp.statement_path(40, 'id-photo')], array[pg_temp.document_path('verified.pdf')]) $$,
  'a restore without the marker still withholds pending sources');
reset role;
delete from storage.objects where name in (pg_temp.statement_path(40, 'id-photo'), pg_temp.document_path('verified.pdf'));
select pg_temp.member(1);
delete from public.work_accident_cases where id = pg_temp.key(30);
reset role;
select is_empty($$ select from private.deferred_file_removals $$, 'a restore produces no cleanup work');
select is_empty($$ select from private.file_backup_retirements where reason = 'deleted' $$, 'a restore creates no retirements');
rollback to restored;

alter table private.deferred_file_removals add constraint refuse_cleanup check (bucket <> 'documents');
select pg_temp.member(1);
select throws_ok($$ select public.work_accident_objects_to_remove(pg_temp.key(20), pg_temp.key(30)) $$,
  '23514', null, 'failed deferral cannot release paths');
reset role;
alter table private.deferred_file_removals drop constraint refuse_cleanup;
select is_empty($$ select from private.deferred_file_removals $$, 'the entire list rolls back');

select pg_temp.member(1);
select results_eq(
  $$ select statement_paths, document_paths from public.work_accident_objects_to_remove(pg_temp.key(20), pg_temp.key(30)) $$,
  $$ values (array[pg_temp.statement_path(40, 'id-photo')], '{}'::text[]) $$,
  'only the photo, which has no backup, is removable now');
select throws_ok($$ delete from public.work_accident_cases where id = pg_temp.key(30) $$,
  'WAS02', null, 'ordinary leftovers still block case deletion');
reset role;
select results_eq($$ delete from storage.objects
     where name in (pg_temp.statement_path(40, 'id-photo'), pg_temp.document_path('verified.pdf')) returning name $$,
  $$ values (pg_temp.statement_path(40, 'id-photo')) $$, 'a stale mixed removal skips the verified PDF');
select pg_temp.member(1);
select results_eq(
  $$ select statement_paths, document_paths from public.work_accident_objects_to_remove(pg_temp.key(20), pg_temp.key(30)) $$,
  $$ values ('{}'::text[], '{}'::text[]) $$, 'retry skips removed and missing objects');
reset role;
select results_eq(
  $$ select bucket, path from private.deferred_file_removals order by 1, 2 $$,
  $$ select * from (values
       ('documents', pg_temp.document_path('1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.pdf')),
       ('documents', pg_temp.document_path('old/copy.pdf')),
       ('documents', pg_temp.document_path('verified.pdf')),
       ('work-accident-statements', pg_temp.statement_path(40, 'typed-copy-12345678.pdf')),
       ('work-accident-statements', pg_temp.statement_path(40, 'paper-original-0123456789abcdef0123456789abcdef')),
       ('work-accident-statements', pg_temp.statement_path(41, 'signed-aaaaaaaa.pdf'))
     ) v order by 1, 2 $$, 'one hold per key covers verified, unleased, expired, shared, old and prefix-only sources');
select is_empty($$ select from private.file_backup_retirements where reason = 'deleted' $$,
  'preparation and retries do not retire anything');

update private.file_backup_versions set verified_at = now() where file_role = 'paper-original';
alter table private.file_backup_retirements add constraint refuse_retirement check (reason <> 'deleted');
select pg_temp.member(1);
select throws_ok($$ delete from public.work_accident_cases where id = pg_temp.key(30) $$,
  '23514', null, 'failed retirement aborts case deletion');
reset role;
alter table private.file_backup_retirements drop constraint refuse_retirement;
select is((select count(*) from public.document_revisions), 1::bigint, 'rollback preserves the revision');
select pg_temp.member(1);
select lives_ok($$ delete from public.work_accident_cases where id = pg_temp.key(30) $$,
  'verification after listing does not strand a prepared case');
select is_empty($$ select from public.work_accident_statements $$, 'the statement is gone');
select is_empty($$ select from storage.objects $$, 'the retained files are no longer visible to members');
reset role;
select results_eq(
  $$ select file_role from private.file_backup_versions join private.file_backup_retirements using (version_id)
     where reason = 'deleted' order by 1 $$,
  $$ values ('attested-original'), ('issued-pdf'), ('paper-original'), ('signed'), ('signed-copy'), ('signed-copy'), ('typed-copy') $$,
  'retirement follows deleted identities including missing files, preserving the earlier replacement');
select is((select count(*) from audit.events where table_name = 'work_accident_cases'
  and action = 'delete' and actor_id = pg_temp.key(1)), 1::bigint, 'the owner deletion remains audited');

select version_id as held_id, path as held_path from private.file_backup_versions
where file_role = 'typed-copy' \gset
grant file_backup_copier to postgres;
set local role file_backup_copier;
select claim_token from public.claim_file_backup(:'held_id') \gset
select count(*) as visible from storage.objects where name = :'held_path' \gset
reset role;
select is(:visible, 1, 'a new lease can read the retained statement after the cascade');

select * from finish();
rollback;
