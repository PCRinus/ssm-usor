begin;
select plan(27);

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
       and has_function_privilege(
         r.oid,
         'public.complete_organization_export_part(uuid, jsonb, jsonb, jsonb, jsonb, text)',
         'execute'
       ) $$,
  'anon and authenticated cannot execute complete_organization_export_part'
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

select throws_ok(
  $$ insert into public.organization_exports (organization_id, kinds, state, ready_at, expires_at, size_bytes, storage_path)
     values ('11111111-0000-4000-8000-000000000001', array['library'], 'ready', now(), now() + interval '7 days', 100, 'archives/x/a.zip') $$,
  '23505',
  null,
  'a ready export alongside a preparing export for the same organization is refused'
);

select lives_ok(
  $$ insert into public.organization_exports (id, organization_id, kinds, state)
     values ('e0000002-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', array['library'], 'failed'),
            ('e0000003-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', array['library'], 'expired'),
            ('e0000004-0000-4000-8000-000000000004', '22222222-0000-4000-8000-000000000002', array['library'], 'preparing') $$,
  'failed, expired and another organization''s preparing rows coexist with an active export'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select is(
  (select count(*)::int from public.organization_exports),
  3,
  'owner reads only their organization''s exports'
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
  (select count(*)::int from public.organization_exports),
  0,
  'specialist reads no exports'
);
select pg_temp.act_as_postgres();

insert into public.organization_export_parts (id, export_id, organization_id, slice_kind, client_id, folder_name, part_order)
values
  ('f0000001-0000-4000-8000-000000000001', 'e0000001-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'client', 'c1c1c1c1-0000-4000-8000-000000000001', 'Client One', 0),
  ('f0000002-0000-4000-8000-000000000002', 'e0000001-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'library', null, null, 1);

create temp table audit_before as select pg_temp.export_audit_count() as n;

select pg_temp.act_as_secret_key();
create temp table first_done as
select * from public.complete_organization_export_part(
  'f0000001-0000-4000-8000-000000000001',
  '[{"path":"parts/e1/f1/a1/0","sizeBytes":512}]'::jsonb,
  '[{"name":"Clienți/Client One/a.pdf","size":512}]'::jsonb,
  '[]'::jsonb,
  '{"stage":"employees","afterId":"e1"}'::jsonb,
  'attempt-1'
);
select pg_temp.act_as_postgres();

select ok(
  (select recorded and next_part_id is not null and not start_join and export_id = 'e0000001-0000-4000-8000-000000000001' from first_done),
  'completing a slice with a cursor creates a follow-on part and does not start join'
);

select results_eq(
  $$ select slice_kind, client_id, folder_name, part_order, continuation, cursor, state
     from public.organization_export_parts
     where id = (select next_part_id from first_done) $$,
  $$ values (
       'client'::public.organization_export_slice_kind,
       'c1c1c1c1-0000-4000-8000-000000000001'::uuid,
       'Client One',
       0,
       1,
       '{"stage":"employees","afterId":"e1"}'::jsonb,
       'pending'::public.organization_export_part_state
     ) $$,
  'the follow-on part keeps slice metadata, increments continuation and carries the cursor'
);

select pg_temp.act_as_secret_key();
select results_eq(
  $$ select recorded, next_part_id, start_join
     from public.complete_organization_export_part(
       'f0000001-0000-4000-8000-000000000001',
       '[{"path":"parts/e1/f1/a2/0","sizeBytes":999}]'::jsonb,
       '[]'::jsonb
     ) $$,
  $$ values (false, null::uuid, false) $$,
  'a duplicate completion of an already-done slice is ignored'
);

select results_eq(
  $$ select recorded, next_part_id, start_join
     from public.complete_organization_export_part(
       'f0000002-0000-4000-8000-000000000002',
       '[{"path":"parts/e1/f2/a1/0","sizeBytes":128}]'::jsonb,
       '[{"name":"Biblioteca/x.docx","size":128}]'::jsonb,
       '["Factură fără PDF"]'::jsonb
     ) $$,
  $$ values (true, null::uuid, false) $$,
  'completing a slice while the follow-on is still pending does not start join'
);
select pg_temp.act_as_postgres();

select is(
  (select join_started_at from public.organization_exports where id = 'e0000001-0000-4000-8000-000000000001'),
  null::timestamptz,
  'join_started_at remains null while a part is pending'
);

select pg_temp.act_as_secret_key();
select results_eq(
  $$ select recorded, next_part_id, start_join
     from public.complete_organization_export_part(
       (select next_part_id from first_done),
       '[{"path":"parts/e1/f3/a1/0","sizeBytes":256}]'::jsonb,
       '[{"name":"Clienți/Client One/b.pdf","size":256}]'::jsonb
     ) $$,
  $$ values (true, null::uuid, true) $$,
  'completing the last pending slice returns start_join = true'
);

select results_eq(
  $$ select recorded, next_part_id, start_join
     from public.complete_organization_export_part(
       (select next_part_id from first_done),
       '[]'::jsonb,
       '[]'::jsonb
     ) $$,
  $$ values (false, null::uuid, false) $$,
  'a second call on the last slice does not start join again'
);
select pg_temp.act_as_postgres();

select ok(
  (select join_started_at is not null and first_slice_taken_at is not null and last_progressed_at is not null
   from public.organization_exports where id = 'e0000001-0000-4000-8000-000000000001'),
  'completing the last slice stamps join_started_at, first_slice_taken_at and last_progressed_at'
);

select is(
  (select chunks from public.organization_export_parts where id = 'f0000001-0000-4000-8000-000000000001'),
  '[{"path":"parts/e1/f1/a1/0","sizeBytes":512}]'::jsonb,
  'the winning attempt''s chunks were preserved against the duplicate delivery'
);

select throws_ok(
  $$ update public.organization_exports set cuprins_bytes = '\x6869'::bytea where id = 'e0000001-0000-4000-8000-000000000001' $$,
  '23514',
  null,
  'cuprins_bytes requires cuprins_modified_at'
);

update public.organization_exports set state = 'expired' where id = 'e0000001-0000-4000-8000-000000000001';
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
  $$ select recorded, next_part_id, start_join
     from public.complete_organization_export_part(
       'f0000009-0000-4000-8000-000000000009',
       '[]'::jsonb,
       '[]'::jsonb
     ) $$,
  $$ values (false, null::uuid, false) $$,
  'completing a part of a failed export is refused'
);
select pg_temp.act_as_postgres();

select * from finish();
rollback;
