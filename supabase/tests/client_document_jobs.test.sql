begin;
select plan(30);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000011', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'spec-bulk-a@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('aaaaaaaa-0000-4000-8000-000000000012', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin-bulk-a@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('bbbbbbbb-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000000', 'authenticated', 'authenticated', 'owner-bulk-b@test', 'x', now(), '{"provider":"email"}', '{}', now(), now());

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000011', 'Org Bulk A'),
  ('22222222-0000-4000-8000-000000000012', 'Org Bulk B');

insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000011', '11111111-0000-4000-8000-000000000011', 'specialist'),
  ('bbbbbbbb-0000-4000-8000-000000000011', '22222222-0000-4000-8000-000000000012', 'owner');

insert into public.clients (id, organization_id, legal_name, cui) values
  ('c1c1c1c1-0000-4000-8000-000000000011', '11111111-0000-4000-8000-000000000011', 'Client A', '1590082'),
  ('c2c2c2c2-0000-4000-8000-000000000012', '22222222-0000-4000-8000-000000000012', 'Client B', '5022670');

insert into public.document_generations (id, organization_id, client_id, document_group, issue_date, first_decision_number) values
  ('99999999-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000011', 'c1c1c1c1-0000-4000-8000-000000000011', 'documentation_set', '2026-01-19', 1),
  ('99999999-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000011', 'c1c1c1c1-0000-4000-8000-000000000011', 'documentation_set', '2026-01-20', 1);

insert into public.client_documents (id, organization_id, client_id, type_key, title, document_group) values
  ('d1d1d1d1-0000-4000-8000-000000000011', '11111111-0000-4000-8000-000000000011', 'c1c1c1c1-0000-4000-8000-000000000011', 'own_instructions', 'Instrucțiuni proprii', 'documentation_set'),
  ('d1d1d1d1-0000-4000-8000-000000000012', '11111111-0000-4000-8000-000000000011', 'c1c1c1c1-0000-4000-8000-000000000011', 'training_themes', 'Tematica de instruire', 'documentation_set'),
  ('d2d2d2d2-0000-4000-8000-000000000011', '22222222-0000-4000-8000-000000000012', 'c2c2c2c2-0000-4000-8000-000000000012', 'own_instructions', 'Instrucțiuni proprii', 'documentation_set');

insert into public.document_revisions (id, organization_id, document_id, revision, status, generation_id, docx_path, issued_at, docx_sha256) values
  ('e1e1e1e1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000011', 'd1d1d1d1-0000-4000-8000-000000000011', 1, 'issued', '99999999-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000011/c1c1c1c1-0000-4000-8000-000000000011/d1d1d1d1-0000-4000-8000-000000000011/1.docx', now(), repeat('a', 64)),
  ('e1e1e1e1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000011', 'd1d1d1d1-0000-4000-8000-000000000011', 2, 'draft', '99999999-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000011/c1c1c1c1-0000-4000-8000-000000000011/d1d1d1d1-0000-4000-8000-000000000011/2.docx', null, null),
  ('e1e1e1e1-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000011', 'd1d1d1d1-0000-4000-8000-000000000012', 1, 'draft', '99999999-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000011/c1c1c1c1-0000-4000-8000-000000000011/d1d1d1d1-0000-4000-8000-000000000012/1.docx', null, null);

create or replace function pg_temp.act_as(user_id text)
returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'app_metadata', '{"provider":"email"}'::jsonb)::text, true);
$$;

create or replace function pg_temp.act_as_service()
returns void language sql as $$
  select set_config('role', 'service_role', true), set_config('request.jwt.claims', '', true);
$$;

select pg_temp.act_as_service();

-- Start an issue job preserving order, pinning draft revision + edited_at + generation_id, and ignoring foreign org docs.
with started as (
  select * from public.start_client_document_job(
    '11111111-0000-4000-8000-000000000011',
    'c1c1c1c1-0000-4000-8000-000000000011',
    'occupational_safety',
    'issue',
    'aaaaaaaa-0000-4000-8000-000000000011',
    'aaaaaaaa-0000-4000-8000-000000000012',
    array[
      'd1d1d1d1-0000-4000-8000-000000000011'::uuid,
      'd2d2d2d2-0000-4000-8000-000000000011'::uuid,
      'd1d1d1d1-0000-4000-8000-000000000012'::uuid
    ]
  )
)
select is((select total_count from started), 2, 'start_client_document_job filters out foreign client documents');

select results_eq(
  $$ select position, document_id, expected_revision_id, expected_generation_id
     from public.client_document_job_items order by position $$,
  $$ values
     (1, 'd1d1d1d1-0000-4000-8000-000000000011'::uuid, 'e1e1e1e1-0000-4000-8000-000000000002'::uuid, '99999999-0000-4000-8000-000000000001'::uuid),
     (2, 'd1d1d1d1-0000-4000-8000-000000000012'::uuid, 'e1e1e1e1-0000-4000-8000-000000000003'::uuid, '99999999-0000-4000-8000-000000000001'::uuid) $$,
  'items preserve input order and pin draft revision id and generation id'
);

select throws_ok(
  $$ select * from public.start_client_document_job(
       '11111111-0000-4000-8000-000000000011',
       'c1c1c1c1-0000-4000-8000-000000000011',
       'occupational_safety',
       'update',
       'aaaaaaaa-0000-4000-8000-000000000011',
       'aaaaaaaa-0000-4000-8000-000000000012',
       array['d1d1d1d1-0000-4000-8000-000000000011'::uuid]
     ) $$,
  '23505',
  null,
  'only one unfinished job per client and set can run at a time'
);

-- Lease mutual exclusion and held vs claimed outcomes.
select is(
  (select outcome from public.claim_client_document_job((select id from public.client_document_jobs limit 1), 'worker-1', 120)),
  'claimed',
  'first worker claims the job lease'
);
select is(
  (select outcome from public.claim_client_document_job((select id from public.client_document_jobs limit 1), 'worker-2', 120)),
  'held',
  'second worker sees held while first worker holds active lease'
);
select public.release_client_document_job((select id from public.client_document_jobs limit 1), 'worker-1');
select is(
  (select outcome from public.claim_client_document_job((select id from public.client_document_jobs limit 1), 'worker-2', 120)),
  'claimed',
  'second worker claims after release'
);

-- Service-role issuing works with unique PDF path, supersedes prior issued revision, and records created_by as issued_by.
select lives_ok(
  $$ select public.issue_client_document_revision(
       '11111111-0000-4000-8000-000000000011',
       'e1e1e1e1-0000-4000-8000-000000000002',
       'aaaaaaaa-0000-4000-8000-000000000012',
       repeat('b', 64),
       '11111111-0000-4000-8000-000000000011/c1c1c1c1-0000-4000-8000-000000000011/d1d1d1d1-0000-4000-8000-000000000011/2-12345678-1234-4123-8123-1234567890ab.pdf',
       repeat('c', 64),
       null,
       '99999999-0000-4000-8000-000000000001',
       true
     ) $$,
  'service_role can issue a matching draft revision with a unique PDF path'
);

select results_eq(
  $$ select id, status::text, issued_by from public.document_revisions where document_id = 'd1d1d1d1-0000-4000-8000-000000000011' order by revision $$,
  $$ values
     ('e1e1e1e1-0000-4000-8000-000000000001'::uuid, 'superseded', null::uuid),
     ('e1e1e1e1-0000-4000-8000-000000000002'::uuid, 'issued', 'aaaaaaaa-0000-4000-8000-000000000012'::uuid) $$,
  'service_role issuance supersedes prior issued revision and preserves impersonating admin as issued_by'
);

-- In-place edit or regeneration rejects issuance with DOC03.
update public.document_revisions set edited_at = now() where id = 'e1e1e1e1-0000-4000-8000-000000000003';
select throws_ok(
  $$ select public.issue_client_document_revision(
       '11111111-0000-4000-8000-000000000011',
       'e1e1e1e1-0000-4000-8000-000000000003',
       'aaaaaaaa-0000-4000-8000-000000000012',
       repeat('d', 64),
       null,
       null,
       null,
       '99999999-0000-4000-8000-000000000001',
       true
     ) $$,
  'DOC03',
  null,
  'in-place manual edit raises DOC03 when checked against expected edited_at'
);

-- Wrong organization raises DOC01.
select throws_ok(
  $$ select public.issue_client_document_revision(
       '22222222-0000-4000-8000-000000000012',
       'e1e1e1e1-0000-4000-8000-000000000003',
       'bbbbbbbb-0000-4000-8000-000000000011',
       repeat('d', 64)
     ) $$,
  'DOC01',
  null,
  'wrong organization cannot issue revision'
);

-- Duplicate recording is idempotent and completes the job once all items are recorded.
select is(
  public.record_client_document_job_item((select id from public.client_document_jobs limit 1), 'd1d1d1d1-0000-4000-8000-000000000011', 'done'),
  true,
  'first record of item 1 returns true'
);
select is(
  public.record_client_document_job_item((select id from public.client_document_jobs limit 1), 'd1d1d1d1-0000-4000-8000-000000000011', 'done'),
  false,
  'duplicate record of item 1 returns false without double counting'
);
select is(
  public.record_client_document_job_item((select id from public.client_document_jobs limit 1), 'd1d1d1d1-0000-4000-8000-000000000012', 'skipped', 'no_draft', 'Ciorna s-a schimbat.'),
  true,
  'recording final item completes job'
);
select results_eq(
  $$ select done_count, skipped_count, failed_count, finished_at is not null, lease_holder is null from public.client_document_jobs $$,
  $$ values (1, 1, 0, true, true) $$,
  'job counts, finished_at and lease release update atomically'
);

-- RLS: Org A reads its job and can stage unique draft paths, Org B sees none, authenticated cannot execute service-role RPC.
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000011');
select is((select count(*)::integer from public.client_document_jobs), 1, 'org A member reads their job');
select is(
  public.is_draft_document_path('11111111-0000-4000-8000-000000000011/c1c1c1c1-0000-4000-8000-000000000011/d1d1d1d1-0000-4000-8000-000000000012/1-12345678-1234-4123-8123-1234567890ab.docx'),
  true,
  'org A member can stage a unique draft docx path for an active draft'
);
select is(
  public.is_draft_document_path('11111111-0000-4000-8000-000000000011/c1c1c1c1-0000-4000-8000-000000000011/d1d1d1d1-0000-4000-8000-000000000011/2-12345678-1234-4123-8123-1234567890ab.docx'),
  false,
  'issued revision cannot accept staged draft paths'
);
-- Authenticated member upserts staged file into storage.objects, swaps docx_path, and deletes replaced 1.docx via Storage RLS.
select pg_temp.act_as_service();
insert into storage.objects (bucket_id, name, owner)
values ('documents', '11111111-0000-4000-8000-000000000011/c1c1c1c1-0000-4000-8000-000000000011/d1d1d1d1-0000-4000-8000-000000000012/1.docx', 'aaaaaaaa-0000-4000-8000-000000000011');
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000011');
select set_config('storage.allow_delete_query', 'true', true);

select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner)
     values (
       'documents',
       '11111111-0000-4000-8000-000000000011/c1c1c1c1-0000-4000-8000-000000000011/d1d1d1d1-0000-4000-8000-000000000012/1-12345678-1234-4123-8123-1234567890ab.docx',
       'aaaaaaaa-0000-4000-8000-000000000011'
     )
     returning name $$,
  'authenticated member can insert staged draft path into storage.objects with RETURNING (INSERT + SELECT RLS)'
);
select lives_ok(
  $$ update public.document_revisions
     set docx_path = '11111111-0000-4000-8000-000000000011/c1c1c1c1-0000-4000-8000-000000000011/d1d1d1d1-0000-4000-8000-000000000012/1-12345678-1234-4123-8123-1234567890ab.docx',
         edited_at = now(),
         edited_by = 'aaaaaaaa-0000-4000-8000-000000000011'
     where id = 'e1e1e1e1-0000-4000-8000-000000000003' $$,
  'authenticated member can swap draft docx_path to a valid staged UUID path'
);
select is(
  public.is_draft_document_path('11111111-0000-4000-8000-000000000011/c1c1c1c1-0000-4000-8000-000000000011/d1d1d1d1-0000-4000-8000-000000000012/1.docx'),
  true,
  'member can still remove replaced 1.docx after swap'
);
with removed as (
  delete from storage.objects
  where bucket_id = 'documents'
    and name = '11111111-0000-4000-8000-000000000011/c1c1c1c1-0000-4000-8000-000000000011/d1d1d1d1-0000-4000-8000-000000000012/1.docx'
  returning name
)
select is((select count(*)::integer from removed), 1, 'authenticated member actually deletes replaced 1.docx from storage.objects');
select throws_ok(
  $$ update public.document_revisions
     set docx_path = '11111111-0000-4000-8000-000000000011/c1c1c1c1-0000-4000-8000-000000000011/d1d1d1d1-0000-4000-8000-000000000012/other.docx'
     where id = 'e1e1e1e1-0000-4000-8000-000000000003' $$,
  '23514',
  null,
  'authenticated member cannot repoint draft docx_path to an arbitrary path'
);
select throws_ok(
  $$ select public.issue_document_revision(
       'e1e1e1e1-0000-4000-8000-000000000003',
       repeat('f', 64),
       '11111111-0000-4000-8000-000000000011/c1c1c1c1-0000-4000-8000-000000000011/d1d1d1d1-0000-4000-8000-000000000012/1.pdf',
       repeat('f', 64),
       '11111111-0000-4000-8000-000000000011/c1c1c1c1-0000-4000-8000-000000000011/d1d1d1d1-0000-4000-8000-000000000012/1.docx'
     ) $$,
  'DOC03',
  null,
  'interactive issue_document_revision rejects stale expected_docx_path with DOC03'
);
select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000011');
select is((select count(*)::integer from public.client_document_jobs), 0, 'org B member sees no org A jobs');
select throws_ok(
  $$ select public.issue_client_document_revision('22222222-0000-4000-8000-000000000012', 'e1e1e1e1-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000011', repeat('e', 64)) $$,
  '42501',
  null,
  'authenticated role cannot call issue_client_document_revision'
);

-- Starting an issue job with no remaining draft raises DOC04 (never leaves null expected_revision_id).
select pg_temp.act_as_service();
select throws_ok(
  $$ select * from public.start_client_document_job(
       '11111111-0000-4000-8000-000000000011',
       'c1c1c1c1-0000-4000-8000-000000000011',
       'occupational_safety',
       'issue',
       'aaaaaaaa-0000-4000-8000-000000000011',
       'aaaaaaaa-0000-4000-8000-000000000011',
       array['d1d1d1d1-0000-4000-8000-000000000011'::uuid]
     ) $$,
  'DOC04',
  null,
  'issue job raises DOC04 when no selected document still has a draft'
);

-- Expired (>1h) job cannot be claimed and is closed instead.
select from public.start_client_document_job(
  '11111111-0000-4000-8000-000000000011',
  'c1c1c1c1-0000-4000-8000-000000000011',
  'occupational_safety',
  'update',
  'aaaaaaaa-0000-4000-8000-000000000011',
  'aaaaaaaa-0000-4000-8000-000000000011',
  array['d1d1d1d1-0000-4000-8000-000000000011'::uuid]
);
update public.client_document_jobs
set requested_at = now() - interval '61 minutes'
where finished_at is null;

select is(
  (select outcome from public.claim_client_document_job((select id from public.client_document_jobs where finished_at is null limit 1), 'worker-3', 120)),
  'done',
  'expired job (>1h) cannot acquire a lease and closes as done'
);
select is(
  (select count(*)::integer from public.client_document_jobs where finished_at is null),
  0,
  'claiming an expired job finishes it in the database'
);

-- Stale 1-hour expiry via watchdog RPC and cascading archived client deletion.
select from public.start_client_document_job(
  '11111111-0000-4000-8000-000000000011',
  'c1c1c1c1-0000-4000-8000-000000000011',
  'occupational_safety',
  'update',
  'aaaaaaaa-0000-4000-8000-000000000011',
  'aaaaaaaa-0000-4000-8000-000000000011',
  array['d1d1d1d1-0000-4000-8000-000000000011'::uuid]
);
update public.client_document_jobs
set requested_at = now() - interval '61 minutes'
where finished_at is null;

select is(public.expire_stale_client_document_jobs(), 1, 'expire_stale_client_document_jobs closes unfinished jobs older than an hour');

update public.clients set archived_at = now() where id = 'c1c1c1c1-0000-4000-8000-000000000011';
select lives_ok(
  $$ select * from public.delete_archived_client('11111111-0000-4000-8000-000000000011', 'c1c1c1c1-0000-4000-8000-000000000011') $$,
  'delete_archived_client succeeds and cascades client document jobs'
);

select * from finish();
rollback;
