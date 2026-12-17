begin;
select no_plan();

create function pg_temp.key(n int) returns uuid language sql immutable as $$
  select ('a7f00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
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

insert into auth.users (id, email) select pg_temp.key(n), 'paper-' || n || '@example.test'
from generate_series(1, 4) n;
insert into public.organizations (id, name) values (pg_temp.key(10), 'Consult'), (pg_temp.key(11), 'Other');
insert into public.organization_members (user_id, organization_id, role) values
  (pg_temp.key(1), pg_temp.key(10), 'owner'), (pg_temp.key(2), pg_temp.key(10), 'specialist'),
  (pg_temp.key(3), pg_temp.key(11), 'owner');
insert into public.clients (id, organization_id, legal_name, cui, stage)
values (pg_temp.key(20), pg_temp.key(10), 'Rapid Livrări S.R.L.', '1590082', 'client');
insert into public.work_accident_cases
  (id, organization_id, client_id, kind, occurred_at, outside_company_name, outside_address, description, suggested_route, start)
values (pg_temp.key(30), pg_temp.key(10), pg_temp.key(20), 'accident', now() - interval '40 days',
  'Rapid Livrări', 'Cluj-Napoca', 'Cădere la rampă.', 'commission', 'event');

create function pg_temp.path(n int) returns text language sql immutable as $$
  select pg_temp.key(10) || '/' || pg_temp.key(20) || '/work-accidents/' || pg_temp.key(30)
    || '/statements/' || pg_temp.key(40) || '/paper-original-' || lpad(n::text,32,'0');
$$;
create function pg_temp.store(n int, mime text default 'image/jpeg') returns void language sql as $$
  insert into storage.objects (id, bucket_id, name, metadata)
  values (pg_temp.key(n), 'work-accident-statements', pg_temp.path(n), jsonb_build_object('size',8,'mimetype',mime));
$$;
create function pg_temp.publish(n int default 50, member_id int default 2, object_id int default null,
  path text default null, digest text default repeat('a',64), size_bytes int default 8, mime text default 'image/jpeg')
returns uuid language sql as $$
  select backup_version_id from public.publish_statement_paper_original(
    pg_temp.key(10), pg_temp.key(20), pg_temp.key(30), pg_temp.key(40), pg_temp.key(member_id),
    pg_temp.key(coalesce(object_id,n)), coalesce(path,pg_temp.path(n)), digest, size_bytes, mime
  ) where committed;
$$;

select pg_temp.member(2);
insert into public.work_accident_statements
  (id, organization_id, client_id, case_id, outside_name, outside_employer_name, role, state)
values (pg_temp.key(40),pg_temp.key(10),pg_temp.key(20),pg_temp.key(30),'Ana Dobre','Consult','witness','on_paper');
select throws_ok($$ select pg_temp.publish() $$, '42501', null, 'members cannot publish directly');
select throws_ok($$ select pg_temp.store(50) $$, '42501', null, 'members cannot upload unchecked bytes');
select throws_ok($$ update public.work_accident_statements set paper_original_path = pg_temp.path(50),
  paper_received_at = now() $$, '42501', null, 'a direct update cannot publish');
reset role;
select is_empty($$ select from information_schema.column_privileges
  where table_name = 'work_accident_statements' and column_name like 'paper_%'
    and grantee in ('authenticated','service_role') and privilege_type in ('INSERT','UPDATE') $$,
  'neither service nor member can bypass publication with an insert or update');
select pg_temp.store(50), pg_temp.store(51), pg_temp.store(52,'image/svg+xml');
select pg_temp.member(2);
select is_empty($$ select from storage.objects where bucket_id = 'work-accident-statements' $$, 'candidates are private');
savepoint disabled;
select pg_temp.service();
select is(pg_temp.publish(), null::uuid, 'disabled publication returns no ID');
select is(pg_temp.publish(), null::uuid, 'a disabled replay needs no ledger');
select throws_ok($$ select pg_temp.publish(digest => repeat('b',64)) $$,
  'PT500', null, 'the committed digest protects a replay even with recording off');
select throws_ok($$ select pg_temp.publish(object_id => 51) $$,
  'PT500', null, 'replay checks the object against Storage even without a ledger');
reset role;
select is_empty($$ select from private.file_backup_versions $$, 'disabled mode records no obligation');
insert into private.file_backup_deployment values (true);
select pg_temp.service();
select throws_ok($$ select pg_temp.publish() $$, 'PT500', null, 'replay cannot register a pre-activation original');
rollback to disabled;
reset role;
select set_config('request.jwt.claims', '', true);

insert into private.file_backup_deployment values (true);
savepoint deleting;
select pg_temp.member(1);
select count(*) from public.prepare_work_accident_delete(pg_temp.key(20),pg_temp.key(30));
select pg_temp.service();
select throws_ok($$ select pg_temp.publish() $$, 'WAC01', null, 'preparation blocks publication');
select throws_ok($$ select pg_temp.store(53) $$, '23514', null, 'a late upload cannot repopulate the folder');
rollback to deleting;
savepoint archived;
update public.clients set archived_at = now();
select pg_temp.service();
select throws_ok($$ select pg_temp.publish() $$, 'CLA01', null, 'archive blocks publication');
rollback to archived;
savepoint closed;
update public.work_accident_cases set ending = 'not_work_accident', closed_at = now();
select pg_temp.service();
select throws_ok($$ select pg_temp.publish() $$, 'WAC01', null, 'a closed case cannot publish');
rollback to closed;
savepoint voided;
select pg_temp.member(2);
update public.work_accident_statements set state = 'voided', voided_at = now(), voided_by = pg_temp.key(2),
  void_reason = 'Greșeală';
select pg_temp.service();
select throws_ok($$ select pg_temp.publish() $$, 'WAS03', null, 'voiding wins against publication');
rollback to voided;

savepoint membership_lost;
delete from public.organization_members where user_id = pg_temp.key(2);
select pg_temp.service();
select throws_ok($$ select pg_temp.publish() $$, '42501', null, 'removed membership blocks publication');
rollback to membership_lost;
select pg_temp.service(3);
select throws_ok($$ select pg_temp.publish() $$, '42501', null, 'actor must match the effective member');
select throws_ok($$ select pg_temp.publish(member_id => 3) $$, '42501', null, 'a foreign owner cannot publish');
select pg_temp.service();
select throws_ok($$ select pg_temp.publish(object_id => 51) $$, '23514', null, 'wrong Storage ID');
select throws_ok($$ select pg_temp.publish(path => pg_temp.path(51)) $$, '23514', null, 'wrong path');
select throws_ok($$ select pg_temp.publish(size_bytes => 7) $$, '23514', null, 'wrong length');
select throws_ok($$ select pg_temp.publish(mime => 'image/png') $$, '23514', null, 'wrong MIME type');
select throws_ok($$ select pg_temp.publish(52, mime => 'image/svg+xml') $$, '23514', null, 'unsupported MIME type');
select throws_ok($$ select pg_temp.publish(digest => null) $$, '23514', null, 'a receipt requires a digest');
select throws_ok($$ select pg_temp.publish(digest => 'bad') $$, '23514', null, 'malformed digest');
reset role;
alter table private.file_backup_versions add constraint refuse_registration check (false);
select pg_temp.service();
select throws_ok($$ select pg_temp.publish() $$, '23514', null, 'registration failure aborts publication');
reset role;
alter table private.file_backup_versions drop constraint refuse_registration;
select is_empty($$ select from public.work_accident_statements where paper_received_at is not null $$,
  'no partial publication');
select is_empty($$ select from private.file_backup_versions $$, 'no rejected version');

insert into public.impersonations (admin_user_id, target_user_id, reason) values (pg_temp.key(4),pg_temp.key(2),'Support');
select pg_temp.service(4);
select pg_temp.publish() as original \gset
select is(pg_temp.publish(), :'original'::uuid, 'identical replay returns the same version');
select throws_ok($$ select pg_temp.publish(digest => repeat('b',64)) $$,
  'PT500', null, 'a mismatched replay cannot authorize removal');
select throws_ok($$ select pg_temp.publish(51) $$, 'WAS03', null, 'a competing upload loses');
select pg_temp.member(2);
select results_eq($$ select name from storage.objects where bucket_id = 'work-accident-statements' $$, $$ values (pg_temp.path(50)) $$,
  'members see only the committed original');
select set_config('storage.allow_delete_query', 'true', true);
select is_empty($$ delete from storage.objects returning id $$, 'no direct removal');
select is_empty($$ update storage.objects set metadata = '{}' returning id $$, 'no direct replacement');
select pg_temp.member(3);
select is_empty($$ select from storage.objects where bucket_id = 'work-accident-statements' $$, 'a foreign owner cannot read it');
reset role;
select results_eq(
  $$ select actor_id, impersonating_user_id from audit.events where table_name = 'work_accident_statements'
     and action = 'update' and source = 'api' $$,
  $$ values (pg_temp.key(4),pg_temp.key(2)) $$, 'one audited update names both accounts');
select results_eq(
  $$ select organization_id, source_id, file_role, revision, path, sha256, size_bytes, content_type
     from private.file_backup_versions $$,
  $$ select s.organization_id, s.id::text, 'paper-original', 1, s.paper_original_path, s.paper_sha256,
     (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype' from public.work_accident_statements s
     join storage.objects o on o.bucket_id = 'work-accident-statements' and o.name = s.paper_original_path
     where s.state = 'on_paper' and s.paper_received_at is not null and o.id = pg_temp.key(50) $$,
  'the statement identifies the committed version and exact metadata');
select throws_ok($$ select private.register_file_backup(pg_temp.key(10), 'paper-original',pg_temp.key(40)::text,
  2,pg_temp.path(51),repeat('a',64),8,'image/jpeg') $$, '23514', null, 'a correction needs another statement');

savepoint gap;
delete from private.file_backup_versions;
select pg_temp.service();
select throws_ok($$ select pg_temp.publish() $$, 'PT500', null, 'a missing ledger entry blocks replay');
rollback to gap;
savepoint archived_deletion;
select pg_temp.member(1);
update public.clients set archived_at = now();
select pg_temp.service(1);
set constraints all immediate;
select is_empty($$ select from public.delete_archived_client(pg_temp.key(10),pg_temp.key(20))
  where path = pg_temp.path(50) $$, 'archived deletion also holds the unverified original');
select pg_temp.service();
select throws_ok($$ select pg_temp.publish() $$, 'PT500', null, 'a lost response cannot release an archived original');
select throws_ok($$ select pg_temp.publish(51) $$, 'CLA01', null,
  'a different upload after client deletion can discard only its own candidate');
rollback to archived_deletion;

select pg_temp.member(1);
select count(*) from public.prepare_work_accident_delete(pg_temp.key(20),pg_temp.key(30));
reset role;
savepoint verified;
update private.file_backup_versions set verified_at = now();
select pg_temp.member(1);
select ok((select pg_temp.path(50) <> all(statement_paths)
  from public.work_accident_objects_to_remove(pg_temp.key(20),pg_temp.key(30))), 'a verified original is withheld');
reset role;
select results_eq($$ select path from private.deferred_file_removals $$, $$ values (pg_temp.path(50)) $$,
  'the verified original is queued');
rollback to verified;
select pg_temp.member(1);
select results_eq($$ select unnest(statement_paths) as name
  from public.work_accident_objects_to_remove(pg_temp.key(20),pg_temp.key(30)) order by name $$,
  $$ values (pg_temp.path(51)), (pg_temp.path(52)) $$, 'only losing attempts can be removed before verification');
reset role;
delete from storage.objects where bucket_id = 'work-accident-statements' and name <> pg_temp.path(50);
select pg_temp.member(1);
delete from public.work_accident_cases where id = pg_temp.key(30);
select is_empty($$ select from storage.objects where bucket_id = 'work-accident-statements' $$, 'the member loses access after deletion');
select pg_temp.service();
select throws_ok($$ select pg_temp.publish() $$, 'PT500', null, 'late replay cannot release pending bytes');
select throws_ok($$ select pg_temp.publish(51) $$, 'WAS03', null,
  'a different upload after case deletion receives a definitive refusal');
reset role;
select results_eq($$ select path from private.deferred_file_removals $$, $$ values (pg_temp.path(50)) $$,
  'the committed original is held for verification');
select is((select version_id from private.file_backup_retirements where reason = 'deleted'), :'original'::uuid,
  'case deletion retires the original');

select * from finish();
rollback;
