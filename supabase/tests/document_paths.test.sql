begin;
select plan(8);

insert into auth.users (id, email, raw_app_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'paths-owner-a@example.test', '{"provider":"email"}'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'paths-specialist-a@example.test', '{"provider":"email"}'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'paths-owner-b@example.test', '{"provider":"email"}');
insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Org A'),
  ('22222222-0000-4000-8000-000000000002', 'Org B');
insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'specialist'),
  ('bbbbbbbb-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'owner');
insert into public.clients (id, organization_id, legal_name, cui) values
  ('c1c1c1c1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Client of A', '1590082'),
  ('c1c1c1c1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'Archived client of A', '5022670'),
  ('c2c2c2c2-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'Client of B', '14399840');

insert into public.work_accident_cases
  (id, organization_id, client_id, kind, occurred_at, outside_company_name, outside_address, description, suggested_route, start)
values ('ca000000-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001',
  'accident', '2026-10-25T19:00:00+02', 'Client of A', 'Strada Atelierului 10', 'S-a produs o cădere.', 'commission', 'event');

create function pg_temp.folder(d integer) returns text language sql immutable as $$
  select case
    when d = 5 then '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000002/'
    when d = 6 then '22222222-0000-4000-8000-000000000002/c2c2c2c2-0000-4000-8000-000000000001/'
    else '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/'
  end || 'd0000000-0000-4000-8000-00000000000' || d;
$$;

insert into public.client_documents (id, organization_id, client_id, type_key, title, document_group, owners_only, work_accident_case_id)
select split_part(pg_temp.folder(d), '/', 3)::uuid, split_part(pg_temp.folder(d), '/', 1)::uuid,
  split_part(pg_temp.folder(d), '/', 2)::uuid, type_key, type_key, document_group::public.document_group, owners_only,
  case when type_key = 'accident_dossier' then 'ca000000-0000-4000-8000-000000000001'::uuid end
from (values
  (1, 'cover_decisions', 'documentation_set', false),
  (2, 'own_instructions', 'documentation_set', false),
  (3, 'accident_dossier', 'other', false),
  (4, 'service_contract', 'other', true),
  (5, 'cover_decisions', 'documentation_set', false),
  (6, 'cover_decisions', 'documentation_set', false)
) as v (d, type_key, document_group, owners_only);

insert into public.document_revisions
  (organization_id, document_id, revision, status, docx_path, pdf_path, issued_at, docx_sha256, pdf_sha256)
select split_part(pg_temp.folder(d), '/', 1)::uuid, split_part(pg_temp.folder(d), '/', 3)::uuid, revision,
  status::public.document_revision_status, docx_path, pdf_path,
  case when status = 'issued' then now() end,
  case when status = 'issued' and docx_path is not null then repeat('a', 64) end,
  case when status = 'issued' and pdf_path is not null then repeat('b', 64) end
from (values
  (1, 1, 'issued', pg_temp.folder(1) || '/1.docx', pg_temp.folder(1) || '/1-12345678-1234-4123-8123-1234567890ab.pdf'),
  (1, 2, 'draft', pg_temp.folder(1) || '/2.docx', null),
  (2, 1, 'draft', '11111111-0000-4000-8000-000000000001/elsewhere/loose.docx', null),
  (3, 1, 'issued', null, pg_temp.folder(3) || '/1.pdf'),
  (3, 2, 'draft', null, pg_temp.folder(3) || '/2.pdf'),
  (4, 1, 'draft', pg_temp.folder(4) || '/1.docx', null),
  (5, 1, 'draft', pg_temp.folder(5) || '/1.docx', null),
  (6, 1, 'draft', pg_temp.folder(6) || '/1.docx', null)
) as v (d, revision, status, docx_path, pdf_path);
update public.clients set archived_at = now() where id = 'c1c1c1c1-0000-4000-8000-000000000002';

create temporary table paths (path text, readable boolean, writable boolean) on commit drop;
insert into paths values
  -- An issued revision: the Word file, the PDF stored, the PDF beside the Word file, the signed copy.
  (pg_temp.folder(1) || '/1.docx', true, false),
  (pg_temp.folder(1) || '/1-12345678-1234-4123-8123-1234567890ab.pdf', true, false),
  (pg_temp.folder(1) || '/1.pdf', true, false),
  (pg_temp.folder(1) || '/1.signed.pdf', true, false),
  (pg_temp.folder(1) || '/1-12345678-1234-4123-8123-1234567890ab.signed.pdf', false, false),
  (pg_temp.folder(1) || '/1-12345678-1234-4123-8123-1234567890ab.docx', false, false),
  -- A draft, and the files staged for it before its row names them.
  (pg_temp.folder(1) || '/2.docx', true, true),
  (pg_temp.folder(1) || '/2.pdf', true, true),
  (pg_temp.folder(1) || '/2.signed.pdf', true, false),
  (pg_temp.folder(1) || '/2-12345678-1234-4123-8123-1234567890ab.docx', true, true),
  (pg_temp.folder(1) || '/2-12345678-1234-4123-8123-1234567890ab.pdf', false, false),
  (pg_temp.folder(1) || '/3-12345678-1234-4123-8123-1234567890ab.docx', false, false),
  (pg_temp.folder(1) || '/2-other.docx', false, false),
  (replace(pg_temp.folder(1), 'c1c1c1c1', 'c9c9c9c9') || '/2.docx', false, false),
  (replace(pg_temp.folder(1), 'd0000000-0000-4000-8000-000000000001', '{d0000000-0000-4000-8000-000000000001}') || '/2.docx', false, false),
  -- A draft whose file is outside its document's folder.
  ('11111111-0000-4000-8000-000000000001/elsewhere/loose.docx', true, true),
  ('11111111-0000-4000-8000-000000000001/elsewhere/loose.pdf', true, true),
  ('11111111-0000-4000-8000-000000000001/elsewhere/loose.signed.pdf', true, false),
  (pg_temp.folder(2) || '/1.docx', true, true),
  -- An accident dossier: its revisions are PDF only, and no file is staged for them.
  (pg_temp.folder(3) || '/1.pdf', true, false),
  (pg_temp.folder(3) || '/1.signed.pdf', true, false),
  (pg_temp.folder(3) || '/1.docx', false, false),
  (pg_temp.folder(3) || '/2.pdf', true, true),
  (pg_temp.folder(3) || '/2.signed.pdf', true, false),
  (pg_temp.folder(3) || '/2.docx', false, false),
  (pg_temp.folder(3) || '/2-12345678-1234-4123-8123-1234567890ab.docx', false, false),
  -- An archived client is read, not written.
  (pg_temp.folder(5) || '/1.docx', true, false),
  (pg_temp.folder(5) || '/1-12345678-1234-4123-8123-1234567890ab.docx', true, false),
  -- Another organization's.
  (pg_temp.folder(6) || '/1.docx', false, false),
  (pg_temp.folder(6) || '/1-12345678-1234-4123-8123-1234567890ab.docx', false, false),
  -- No revision's.
  ('11111111-0000-4000-8000-000000000001/signed-sheets/not-a-uuid/v1.pdf', false, false),
  ('.signed.pdf', false, false),
  ('', false, false);
create temporary table contract_paths (path text) on commit drop;
insert into contract_paths values
  (pg_temp.folder(4) || '/1.docx'),
  (pg_temp.folder(4) || '/1.pdf'),
  (pg_temp.folder(4) || '/1-12345678-1234-4123-8123-1234567890ab.docx');
grant select on paths, contract_paths to authenticated;

create function pg_temp.act_as(user_id text) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated',
      'app_metadata', '{"provider":"email"}'::jsonb)::text, true);
$$;

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000002');
select results_eq(
  'select path, public.is_readable_document_path(path) from paths order by path',
  'select path, readable from paths order by path',
  'a specialist reads the files of the revisions of their organization, and no other'
);
select results_eq(
  'select path, public.is_draft_document_path(path) from paths order by path',
  'select path, writable from paths order by path',
  'and writes only those of a draft of an active client'
);
select is_empty(
  'select path from contract_paths where public.is_readable_document_path(path) or public.is_draft_document_path(path)',
  'a specialist neither reads nor writes the files of a document for owners only'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select is_empty(
  'select path from contract_paths where not public.is_readable_document_path(path) or not public.is_draft_document_path(path)',
  'an owner does both'
);

select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000001');
select results_eq(
  'select path from paths where public.is_readable_document_path(path) or public.is_draft_document_path(path) order by path',
  $$ select path from paths where path like '22222222%' order by path $$,
  'another organization reaches only its own'
);

select throws_ok(
  $$ select private.document_revisions_near_path('x') $$,
  '42501',
  null,
  'a member cannot call the lookup itself'
);

-- A draft whose PDF would land on a PDF-only revision's file must not open it.
reset role;
insert into public.client_documents (id, organization_id, client_id, type_key, title, document_group)
values ('d0000000-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000001',
  'c1c1c1c1-0000-4000-8000-000000000001', 'cover_instructions', 'cover_instructions', 'documentation_set');
insert into public.document_revisions (organization_id, document_id, revision, docx_path)
values ('11111111-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000007', 1, pg_temp.folder(3) || '/1.docx');
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000002');
select ok(public.is_draft_document_path(pg_temp.folder(3) || '/1.docx'), 'a draft beside a PDF-only revision writes its own Word file');
select ok(not public.is_draft_document_path(pg_temp.folder(3) || '/1.pdf'), 'and not the PDF of the other');

select * from finish();
rollback;
