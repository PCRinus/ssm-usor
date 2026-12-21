begin;
select plan(51);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select v.id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v.email, '', now(), '{"provider":"email"}'::jsonb, '{}', now(), now()
from (values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'owner-a@example.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'specialist-a@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'owner-b@example.com')
) as v (id, email);

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Org A'),
  ('22222222-0000-4000-8000-000000000002', 'Org B');

insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'specialist'),
  ('bbbbbbbb-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'owner');

create or replace function pg_temp.act_as(p_user_id text)
returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_user_id, 'role', 'authenticated')::text, true),
         set_config('request.headers', '{}', true);
$$;

create or replace function pg_temp.act_as_secret_key(p_headers jsonb default '{}')
returns void language sql as $$
  select set_config('role', 'service_role', true),
         set_config('request.jwt.claims', '{"role":"service_role"}', true),
         set_config('request.headers', p_headers::text, true);
$$;

create or replace function pg_temp.act_as_postgres()
returns void language sql as $$
  select set_config('role', 'postgres', true),
         set_config('request.jwt.claims', '', true),
         set_config('request.headers', '', true);
$$;

create or replace function pg_temp.export_audit_count()
returns bigint language sql security definer as $$
  select count(*) from audit.events where table_name in ('organization_exports', 'organization_export_parts');
$$;

grant execute on all functions in schema pg_temp to authenticated, service_role;

select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'organization-exports' $$,
  $$ values (false, 5368709120::bigint, null::text[]) $$,
  'organization-exports bucket is private, 5 GiB, with no MIME list'
);

select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'work-accident-statements' $$,
  $$ values (false, 26214400::bigint, null::text[]) $$,
  'work-accident-statements bucket has a 25 MiB limit and no MIME list'
);

select is(
  (select count(*)::int from storage.buckets where file_size_limit is null),
  0,
  'every storage bucket sets its own file_size_limit'
);

select is(
  (select count(*)::int from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and (coalesce(qual, '') like '%organization-exports%' or coalesce(with_check, '') like '%organization-exports%')),
  0,
  'organization-exports bucket has no storage policy for members'
);

select is_empty(
  $$ select r.rolname
     from pg_roles r
     where r.rolname in ('anon', 'authenticated')
       and has_table_privilege(r.oid, 'public.organization_export_parts'::regclass, 'select, insert, update, delete') $$,
  'anon and authenticated have no table privileges on organization_export_parts'
);

select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'organization_export_parts'),
  0,
  'organization_export_parts has no RLS policies'
);

select is_empty(
  $$ select r.rolname
     from pg_roles r
     where r.rolname in ('anon', 'authenticated')
       and (
         has_function_privilege(
           r.oid,
           'public.complete_organization_export_part(uuid, jsonb, jsonb, jsonb, text)',
           'execute'
         )
         or has_function_privilege(
           r.oid,
           'public.create_organization_export(uuid, text[], boolean, uuid, jsonb)',
           'execute'
         )
         or has_function_privilege(
           r.oid,
           'public.finalize_organization_export(uuid, text, text, bigint, timestamptz, timestamptz)',
           'execute'
         )
         or has_function_privilege(
           r.oid,
           'public.fail_organization_export(uuid, uuid, text, timestamptz)',
           'execute'
         )
       ) $$,
  'anon and authenticated cannot execute export RPCs'
);

select pg_temp.act_as_secret_key('{"x-audit-actor": "aaaaaaaa-0000-4000-8000-000000000001"}');
insert into public.organization_exports (id, organization_id, kinds, include_archived, requested_by, state)
values (
  'e0000001-0000-4000-8000-000000000001',
  '11111111-0000-4000-8000-000000000001',
  array['client_documentation', 'library'],
  false,
  'aaaaaaaa-0000-4000-8000-000000000001',
  'preparing'
);
select pg_temp.act_as_postgres();

select results_eq(
  $$ select action, actor_id, source, organization_id, details
     from audit.events
     where table_name = 'organization_exports' and row_id = 'e0000001-0000-4000-8000-000000000001' $$,
  $$ values (
       'insert',
       'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
       'api',
       '11111111-0000-4000-8000-000000000001'::uuid,
       '{"kinds": [null, ["client_documentation", "library"]]}'::jsonb
     ) $$,
  'inserting an export with x-audit-actor writes an audit event with kinds kept'
);

select throws_ok(
  $$ insert into public.organization_exports (organization_id, kinds, state)
     values ('11111111-0000-4000-8000-000000000001', array['library'], 'preparing') $$,
  '23505',
  null,
  'a second preparing export for the same organization is refused'
);

select lives_ok(
  $$ insert into public.organization_exports (id, organization_id, kinds, state, ready_at, expires_at, size_bytes, storage_path)
     values ('e0000005-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000001', array['library'], 'ready', now(), now() + interval '7 days', 100, 'archives/e5/a.zip') $$,
  'a ready export can coexist with a preparing export for the same organization'
);

select throws_ok(
  $$ insert into public.organization_exports (organization_id, kinds, state, ready_at, expires_at, size_bytes, storage_path)
     values ('11111111-0000-4000-8000-000000000001', array['library'], 'ready', now(), now() + interval '7 days', 200, 'archives/x/b.zip') $$,
  '23505',
  null,
  'a second ready export for the same organization is refused'
);

delete from public.organization_exports where id = 'e0000005-0000-4000-8000-000000000005';

select throws_ok(
  $$ insert into public.organization_exports (organization_id, kinds, state)
     values ('11111111-0000-4000-8000-000000000001', array['library'], 'failed') $$,
  '23514',
  null,
  'a failed export requires failed_at'
);

select lives_ok(
  $$ insert into public.organization_exports (id, organization_id, kinds, state, failed_at)
     values ('e0000002-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', array['library'], 'failed', now()),
            ('e0000003-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', array['library'], 'expired', null),
            ('e0000004-0000-4000-8000-000000000004', '22222222-0000-4000-8000-000000000002', array['library'], 'preparing', null) $$,
  'failed, expired and another organization''s preparing rows coexist with an active export'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select is(
  (select count(*)::int from (
    select id, organization_id, kinds, include_archived, requested_by, requested_at, state, ready_at, expires_at, size_bytes
    from public.organization_exports
  ) as allowed_cols),
  3,
  'owner reads the allowed columns of their organization''s exports'
);
select throws_ok(
  $$ select upload_url from public.organization_exports $$,
  '42501', null, 'owner cannot read upload_url'
);
select throws_ok(
  $$ select storage_path from public.organization_exports $$,
  '42501', null, 'owner cannot read storage_path'
);
select throws_ok(
  $$ select join_lease_holder from public.organization_exports $$,
  '42501', null, 'owner cannot read join_lease_holder'
);
select throws_ok(
  $$ select cuprins from public.organization_exports $$,
  '42501', null, 'owner cannot read cuprins'
);
select throws_ok(
  $$ insert into public.organization_exports (organization_id, kinds) values ('11111111-0000-4000-8000-000000000001', array['library']) $$,
  '42501', null, 'owner cannot insert exports directly'
);
select throws_ok(
  $$ update public.organization_exports set state = 'failed' where id = 'e0000001-0000-4000-8000-000000000001' $$,
  '42501', null, 'owner cannot update exports directly'
);
select throws_ok(
  $$ delete from public.organization_exports where id = 'e0000001-0000-4000-8000-000000000001' $$,
  '42501', null, 'owner cannot delete exports directly'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000002');
select is(
  (select count(*)::int from (
    select id from public.organization_exports
  ) as specialist_view),
  0,
  'specialist reads no exports'
);

select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000001');
select is_empty(
  $$ select id from public.organization_exports
     where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  'an owner of another organization sees none of this organization''s exports'
);
select results_eq(
  $$ select id from public.organization_exports $$,
  $$ values ('e0000004-0000-4000-8000-000000000004'::uuid) $$,
  'an owner of another organization sees only their own organization''s exports'
);

select pg_temp.act_as_postgres();
select set_config('role', 'anon', true),
       set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok(
  $$ select id from public.organization_exports $$,
  '42501', null, 'anon cannot select organization_exports'
);
select pg_temp.act_as_postgres();

insert into public.organization_export_parts (id, export_id, organization_id, slice_kind, client_id, folder_name, part_order)
values
  ('f0000001-0000-4000-8000-000000000001', 'e0000001-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'client', 'c1c1c1c1-0000-4000-8000-000000000001', 'Clienți/Client One', 0),
  ('f0000002-0000-4000-8000-000000000002', 'e0000001-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'library', null, null, 1);

create temp table audit_before as select pg_temp.export_audit_count() as n;

select pg_temp.act_as_secret_key();
select results_eq(
  $$ select recorded, start_join, export_id
     from public.complete_organization_export_part(
       '99999999-0000-4000-8000-000000000009',
       '[]'::jsonb,
       '[]'::jsonb
     ) $$,
  $$ values (false, false, null::uuid) $$,
  'completing a missing part returns recorded = false without falling through'
);

select results_eq(
  $$ select recorded, start_join, export_id
     from public.complete_organization_export_part(
       'f0000001-0000-4000-8000-000000000001',
       '[{"path":"parts/e1/f1/a1/0","sizeBytes":512}]'::jsonb,
       '[{"name":"Clienți/Client One/a.pdf","size":512}]'::jsonb,
       '[]'::jsonb,
       'attempt-1'
     ) $$,
  $$ values (true, false, 'e0000001-0000-4000-8000-000000000001'::uuid) $$,
  'completing a slice while another is pending records it and does not start join'
);

select results_eq(
  $$ select recorded, start_join
     from public.complete_organization_export_part(
       'f0000001-0000-4000-8000-000000000001',
       '[{"path":"parts/e1/f1/a2/0","sizeBytes":999}]'::jsonb,
       '[]'::jsonb
     ) $$,
  $$ values (false, false) $$,
  'a duplicate completion of an already-done slice is ignored'
);
select pg_temp.act_as_postgres();

select is(
  (select join_started_at from public.organization_exports where id = 'e0000001-0000-4000-8000-000000000001'),
  null::timestamptz,
  'join_started_at remains null while a part is pending'
);

select pg_temp.act_as_secret_key();
select results_eq(
  $$ select recorded, start_join
     from public.complete_organization_export_part(
       'f0000002-0000-4000-8000-000000000002',
       '[{"path":"parts/e1/f2/a1/0","sizeBytes":128}]'::jsonb,
       '[{"name":"Biblioteca/x.docx","size":128}]'::jsonb,
       '["Factură fără PDF"]'::jsonb
     ) $$,
  $$ values (true, true) $$,
  'completing the last pending slice returns start_join = true'
);

select results_eq(
  $$ select recorded, start_join
     from public.complete_organization_export_part(
       'f0000002-0000-4000-8000-000000000002',
       '[]'::jsonb,
       '[]'::jsonb
     ) $$,
  $$ values (false, false) $$,
  'a second call on the last slice does not start join again'
);
select pg_temp.act_as_postgres();

select ok(
  (select join_started_at is not null and last_progressed_at is not null
   from public.organization_exports where id = 'e0000001-0000-4000-8000-000000000001'),
  'completing the last slice stamps join_started_at and last_progressed_at'
);

select is(
  (select chunks from public.organization_export_parts where id = 'f0000001-0000-4000-8000-000000000001'),
  '[{"path":"parts/e1/f1/a1/0","sizeBytes":512}]'::jsonb,
  'the winning attempt''s chunks were preserved against the duplicate delivery'
);

update public.organization_exports set state = 'ready', ready_at = now(), expires_at = now() + interval '7 days', size_bytes = 512, storage_path = 'archives/e1/a.zip'
where id = 'e0000001-0000-4000-8000-000000000001';
delete from public.organization_exports where id = 'e0000003-0000-4000-8000-000000000003';

select is(
  pg_temp.export_audit_count() - (select n from audit_before),
  0::bigint,
  'updates, deletes and part writes produce no audit events'
);

insert into public.organization_export_parts (id, export_id, organization_id, slice_kind, part_order)
values ('f0000009-0000-4000-8000-000000000009', 'e0000002-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'library', 0);

select pg_temp.act_as_secret_key();
select results_eq(
  $$ select recorded, start_join
     from public.complete_organization_export_part(
       'f0000009-0000-4000-8000-000000000009',
       '[]'::jsonb,
       '[]'::jsonb
     ) $$,
  $$ values (false, false) $$,
  'completing a part of a failed export is refused'
);
select pg_temp.act_as_postgres();

select pg_temp.act_as_secret_key('{"x-audit-actor": "aaaaaaaa-0000-4000-8000-000000000001"}');
create temp table rpc_created as
select * from public.create_organization_export(
  '11111111-0000-4000-8000-000000000001',
  array['client_documentation', 'library'],
  false,
  'aaaaaaaa-0000-4000-8000-000000000001',
  '[
    {"slice_kind":"client","client_id":"c1c1c1c1-0000-4000-8000-000000000001","folder_name":"Client One","part_order":0},
    {"slice_kind":"library","client_id":null,"folder_name":null,"part_order":1}
  ]'::jsonb
);
select pg_temp.act_as_postgres();

select ok(
  (select export_id is not null and cardinality(part_ids) = 2 from rpc_created),
  'create_organization_export inserts the export and its parts alongside an existing ready export'
);

select is(
  (select state from public.organization_exports where id = 'e0000001-0000-4000-8000-000000000001'),
  'ready'::public.organization_export_state,
  'create_organization_export leaves the previous ready export intact'
);

select results_eq(
  $$ select actor_id, source from audit.events
     where table_name = 'organization_exports' and row_id = (select export_id from rpc_created) $$,
  $$ values ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'api') $$,
  'create_organization_export preserves x-audit-actor attribution'
);

select pg_temp.act_as_secret_key();
select throws_ok(
  $$ select * from public.create_organization_export(
       '11111111-0000-4000-8000-000000000001',
       array['library'],
       false,
       'aaaaaaaa-0000-4000-8000-000000000001',
       '[{"slice_kind":"library","client_id":null,"folder_name":null,"part_order":0}]'::jsonb
     ) $$,
  '23505',
  null,
  'create_organization_export refuses while another export is preparing'
);
select pg_temp.act_as_postgres();

update public.organization_exports
set join_lease_holder = 'holder-1', join_lease_heartbeat_at = now()
where id = (select export_id from rpc_created);

select pg_temp.act_as_secret_key();
select is_empty(
  $$ select * from public.finalize_organization_export(
       (select export_id from rpc_created),
       'wrong-holder',
       'archives/new/a.zip',
       1024,
       now(),
       now() + interval '7 days'
     ) $$,
  'finalize_organization_export with a wrong lease holder returns no row'
);
select pg_temp.act_as_postgres();

select set_eq(
  $$ select id, state from public.organization_exports
     where id in ('e0000001-0000-4000-8000-000000000001', (select export_id from rpc_created)) $$,
  $$ values
       ('e0000001-0000-4000-8000-000000000001'::uuid, 'ready'::public.organization_export_state),
       ((select export_id from rpc_created), 'preparing'::public.organization_export_state) $$,
  'a wrong lease holder leaves both the preparing and previous ready rows untouched'
);

select pg_temp.act_as_secret_key();
create temp table rpc_finalized as
select * from public.finalize_organization_export(
  (select export_id from rpc_created),
  'holder-1',
  'archives/new/a.zip',
  1024,
  now(),
  now() + interval '7 days'
);
select pg_temp.act_as_postgres();

select ok(
  (select id = (select export_id from rpc_created)
     and organization_id = '11111111-0000-4000-8000-000000000001'
     and size_bytes = 1024
     and replaced_export_id = 'e0000001-0000-4000-8000-000000000001'
     and replaced_storage_path = 'archives/e1/a.zip'
   from rpc_finalized),
  'finalize_organization_export marks the new archive ready and returns the replaced ready row'
);

select ok(
  (select e_old.state = 'expired'
     and e_new.state = 'ready'
     and e_new.storage_path = 'archives/new/a.zip'
     and e_new.swept_at is null
     and e_new.join_lease_holder is null
     and e_new.join_lease_heartbeat_at is null
   from public.organization_exports e_old,
        public.organization_exports e_new
   where e_old.id = 'e0000001-0000-4000-8000-000000000001'
     and e_new.id = (select export_id from rpc_created)),
  'finalize_organization_export expires the old ready row, clears the lease and leaves swept_at null'
);

select pg_temp.act_as_secret_key();
select is_empty(
  $$ select * from public.finalize_organization_export(
       (select export_id from rpc_created),
       'holder-1',
       'archives/new/a.zip',
       1024,
       now(),
       now() + interval '7 days'
     ) $$,
  'a second finalize_organization_export on an already-ready row returns no row'
);
select pg_temp.act_as_postgres();

update public.organization_exports
set join_lease_holder = 'org-b-holder', join_lease_heartbeat_at = now()
where id = 'e0000004-0000-4000-8000-000000000004';

select pg_temp.act_as_secret_key();
create temp table rpc_finalized_first as
select * from public.finalize_organization_export(
  'e0000004-0000-4000-8000-000000000004',
  'org-b-holder',
  'archives/e4/a.zip',
  2048,
  now(),
  now() + interval '7 days'
);
select pg_temp.act_as_postgres();

select ok(
  (select id = 'e0000004-0000-4000-8000-000000000004'
     and replaced_export_id is null
     and replaced_storage_path is null
   from rpc_finalized_first),
  'finalize_organization_export with no earlier ready row returns null replaced_*'
);

select pg_temp.act_as_secret_key();
create temp table rpc_empty as
select * from public.create_organization_export(
  '11111111-0000-4000-8000-000000000001',
  array['client_documentation'],
  false,
  'aaaaaaaa-0000-4000-8000-000000000001',
  '[]'::jsonb
);
select pg_temp.act_as_postgres();

select ok(
  (select cardinality(r.part_ids) = 0
     and e.join_started_at is not null
     and e.last_progressed_at is not null
   from rpc_empty r join public.organization_exports e on e.id = r.export_id),
  'create_organization_export starts join immediately and sets last_progressed_at when given zero parts'
);

insert into public.organization_export_parts (id, export_id, organization_id, slice_kind, part_order, state)
values ('f0000010-0000-4000-8000-000000000010', (select export_id from rpc_empty), '11111111-0000-4000-8000-000000000001', 'library', 0, 'done');

update public.organization_exports
set join_lease_holder = 'live-holder', join_lease_heartbeat_at = now()
where id = (select export_id from rpc_empty);

select pg_temp.act_as_secret_key();
select is(
  public.fail_organization_export(
    (select export_id from rpc_empty),
    p_pending_part_id => 'f0000010-0000-4000-8000-000000000010'
  ),
  false,
  'fail_organization_export refuses when p_pending_part_id is already done'
);

select is(
  public.fail_organization_export(
    (select export_id from rpc_empty),
    p_expected_lease_holder => 'other-holder'
  ),
  false,
  'fail_organization_export refuses when another holder holds a live lease'
);

select is(
  public.fail_organization_export(
    (select export_id from rpc_empty),
    p_max_last_progressed_at => now() - interval '1 second'
  ),
  false,
  'fail_organization_export refuses when last_progressed_at advanced past p_max_last_progressed_at'
);
select pg_temp.act_as_postgres();

update public.organization_exports
set join_lease_heartbeat_at = now() - interval '3 minutes'
where id = (select export_id from rpc_empty);

select pg_temp.act_as_secret_key();
select is(
  public.fail_organization_export(
    (select export_id from rpc_empty),
    p_expected_lease_holder => 'other-holder',
    p_max_last_progressed_at => now()
  ),
  true,
  'fail_organization_export transitions preparing to failed when lease is stale and progress matches'
);

select is(
  public.fail_organization_export((select export_id from rpc_empty)),
  false,
  'fail_organization_export returns false when the export is already failed'
);
select pg_temp.act_as_postgres();

select * from finish();
rollback;
