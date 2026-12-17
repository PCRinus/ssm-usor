begin;
select plan(6);

select is_empty(
  $$ select r.rolname, p.proname from pg_roles r cross join pg_proc p
     where r.rolname in ('anon', 'authenticated', 'service_role', 'file_backup_copier', 'file_backup_dispatcher')
       and p.pronamespace = 'private'::regnamespace
       and p.proname = 'retire_deleted_files'
       and has_function_privilege(r.oid, p.oid, 'execute') $$,
  'application and backup roles cannot invoke the retirement trigger'
);
select is_empty(
  $$ select rolname from pg_roles where rolname in
       ('anon', 'authenticated', 'service_role', 'file_backup_copier', 'file_backup_dispatcher')
     and (has_table_privilege(oid, 'private.file_backup_retirements', 'select, insert, update, delete')
       or has_table_privilege(oid, 'private.deferred_file_removals', 'select, insert, update, delete')) $$,
  'the events and removal requests stay private'
);

select throws_ok(
  $$ insert into private.deferred_file_removals (organization_id, bucket, path)
     values ('22222222-0000-4000-8000-000000000002', 'documents',
             '11111111-0000-4000-8000-000000000001/shared.pdf') $$,
  '23514', null, 'a foreign path cannot be queued for removal'
);

insert into private.file_backup_deployment values (true);
create temp table sources (organization_id uuid, id uuid);
insert into sources values ('11111111-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000003');
create trigger retire_files after delete on sources
  for each row execute function private.retire_deleted_files('draft-pdf', 'issued-pdf');

select private.register_file_backup(
  organization_id, role_name, id::text, 1, organization_id || '/shared.pdf', repeat('a',64), 100, 'application/pdf'
) from sources cross join unnest(array['draft-pdf', 'issued-pdf', 'signed-copy']) role_name;

select throws_ok(
  $$ insert into private.file_backup_retirements
     select version_id, 'expired', now() from private.file_backup_versions limit 1 $$,
  '23514', null, 'only contract reasons are accepted'
);
insert into private.file_backup_retirements
select version_id, 'replaced', transaction_timestamp() from private.file_backup_versions where file_role = 'draft-pdf';
delete from sources;
select results_eq(
  $$ select v.file_role, r.reason from private.file_backup_versions v
     left join private.file_backup_retirements r using (version_id) order by v.file_role $$,
  $$ values ('draft-pdf', 'replaced'), ('issued-pdf', 'deleted'), ('signed-copy', null::text) $$,
  'deletion retires only the named roles and preserves a previous replacement'
);
select is((select retired_at from private.file_backup_retirements where reason = 'replaced'), transaction_timestamp(),
  'deleting the source cannot restart the replacement window');

select * from finish();
rollback;
