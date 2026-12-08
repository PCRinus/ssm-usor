begin;
select plan(33);

create function pg_temp.key(n integer) returns uuid language sql immutable as $$
  select ('b2000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.act_as(n integer) returns void language sql as $$
  select set_config('role', case when n is null then 'postgres' else 'authenticated' end, true),
    set_config('request.jwt.claims', case when n is null then '' else
      json_build_object('sub', pg_temp.key(n), 'role', 'authenticated',
        'app_metadata', '{"provider":"email"}'::jsonb)::text end, true);
$$;
create function pg_temp.dossier_path(n integer) returns text language sql immutable as $$
  select pg_temp.key(10) || '/' || pg_temp.key(20) || '/' || pg_temp.key(50) || '/' || n || '.pdf';
$$;
create function pg_temp.send(revisions uuid[]) returns uuid language sql as $$
  select public.add_work_accident_sending(client_id, id, updated_at,
    '{"step":"dossier_to_itm","sent_on":"2026-10-27","recipient":"ITM Cluj","channel":"post"}',
    '{}'::uuid[], revisions)
  from public.work_accident_cases where id = pg_temp.key(40);
$$;
create function pg_temp.snapshot_sources() returns void language sql as $$
  update public.document_revisions
  set data_snapshot = jsonb_build_object('sourceState', public.work_accident_dossier_source_state(pg_temp.key(40)))
  where id = pg_temp.key(60);
$$;

insert into auth.users (id, email, raw_app_meta_data)
select pg_temp.key(n), 'dossier-' || n || '@example.test', '{"provider":"email"}'
from generate_series(1, 2) n;
insert into public.organizations (id, name)
values (pg_temp.key(10), 'Rapid Livrări'), (pg_temp.key(11), 'Atelier Nord');
insert into public.organization_members (user_id, organization_id, role)
values (pg_temp.key(1), pg_temp.key(10), 'owner'), (pg_temp.key(2), pg_temp.key(11), 'owner');
insert into public.clients (id, organization_id, legal_name, cui, stage)
values (pg_temp.key(20), pg_temp.key(10), 'Rapid Livrări S.R.L.', '1590082', 'client');
insert into public.employees (id, organization_id, client_id, first_name, last_name, job_title, hired_at)
values (pg_temp.key(30), pg_temp.key(10), pg_temp.key(20), 'Andrei', 'Mihăilescu', 'Curier', '2025-01-01');
insert into public.work_accident_cases
  (id, organization_id, client_id, kind, occurred_at, outside_company_name, outside_address, description, suggested_route, start)
select pg_temp.key(n), pg_temp.key(10), pg_temp.key(20), 'accident', '2026-10-25T19:00:00+02', 'Rapid Livrări S.R.L.',
  'Strada Atelierului 10', 'S-a produs o cădere.', 'commission', 'event'
from generate_series(40, 41) n;
insert into public.work_accident_victims (organization_id, client_id, case_id, employee_id, consequence)
values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(30), 'temporary_incapacity');
insert into public.client_documents (id, organization_id, client_id, work_accident_case_id, type_key, title, document_group)
values (pg_temp.key(50), pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), 'accident_dossier', 'Dosar', 'other'),
  (pg_temp.key(51), pg_temp.key(10), pg_temp.key(20), pg_temp.key(41), 'accident_communication', 'Comunicare', 'other');
insert into public.document_revisions (id, organization_id, document_id, revision, docx_path, status, issued_at, docx_sha256)
values (pg_temp.key(61), pg_temp.key(10), pg_temp.key(51), 1,
  pg_temp.key(10) || '/' || pg_temp.key(20) || '/' || pg_temp.key(51) || '/1.docx', 'issued', now(), repeat('a', 64));

insert into public.signed_sheets (id, organization_id, client_id, employee_id, domain, storage_path, digest, version, row_capacity, certified_at)
values (pg_temp.key(70), pg_temp.key(10), pg_temp.key(20), pg_temp.key(30), 'ssm',
  pg_temp.key(10) || '/signed-sheets/' || pg_temp.key(20) || '/' || pg_temp.key(30) || '/ssm-1/v2-new.pdf',
  repeat('a', 64), 2, 8, '2026-10-25T16:00:00Z');
insert into audit.events (occurred_at, action, table_name, row_id, organization_id, details, source)
values ('2026-10-25T16:40:00Z', 'insert', 'signed_sheets', pg_temp.key(70), pg_temp.key(10), '{"version":[null,1]}', 'database'),
  ('2026-10-25T21:59:59Z', 'update', 'signed_sheets', pg_temp.key(70), pg_temp.key(10), '{"version":[1,2]}', 'database');
insert into storage.objects (bucket_id, name, created_at)
select 'documents', left(storage_path, length(storage_path) - length('v2-new.pdf')) || 'v1-old.pdf', '2026-10-25T16:38:00Z'
from public.signed_sheets where id = pg_temp.key(70);

insert into storage.objects (bucket_id, name, created_at)
select 'documents', left(storage_path, length(storage_path) - length('v2-new.pdf')) || 'v1-decoy.pdf', '2026-10-25T16:37:00Z'
from public.signed_sheets where id = pg_temp.key(70);
insert into storage.objects (bucket_id, name, created_at)
select 'documents', storage_path, '2026-10-25T21:58:00Z' from public.signed_sheets where id = pg_temp.key(70);

insert into public.signed_sheets (id, organization_id, client_id, employee_id, domain, sequence, storage_path, digest, version, row_capacity, certified_at)
select pg_temp.key(71), organization_id, client_id, employee_id, domain, 2,
  replace(storage_path, '/ssm-1/v2-new.pdf', '/ssm-2/v1-current.pdf'),
  repeat('b', 64), 1, 8, '2026-10-25T16:00:00Z'
from public.signed_sheets where id = pg_temp.key(70);
insert into storage.objects (bucket_id, name, created_at)
select 'documents', storage_path, '2026-10-25T16:00:00Z' from public.signed_sheets where id = pg_temp.key(71);
select is((select details -> 'storage_path' ->> 1 from audit.events
  where table_name = 'signed_sheets' and row_id = pg_temp.key(71) and action = 'insert'),
  (select storage_path from public.signed_sheets where id = pg_temp.key(71)),
  'the audit event keeps the exact storage path');

select pg_temp.act_as(1);
select ok((select storage_path from public.work_accident_training_sheet_copies(pg_temp.key(40)) where sequence = 1)
  like '%/ssm-1/v1-old.pdf', 'the latest eligible legacy path wins and the version issued five hours later is excluded');
select ok((select storage_path from public.work_accident_training_sheet_copies(pg_temp.key(40)) where sequence = 2)
  like '%/ssm-2/v1-current.pdf', 'a version-one sheet falls back to its current file without earlier audit history');
select throws_ok($$ insert into public.document_revisions (organization_id, document_id, revision, pdf_path)
  values (pg_temp.key(10), pg_temp.key(51), 2, pg_temp.dossier_path(2)) $$,
  '23514', null, 'a case Word document cannot have a PDF-only revision');
select throws_ok($$ insert into public.document_revisions (organization_id, document_id, revision, pdf_path)
  values (pg_temp.key(10), pg_temp.key(50), 2, pg_temp.dossier_path(9)) $$,
  '23514', null, 'a revision cannot point at a mismatched storage path');
select lives_ok($$ insert into public.document_revisions (id, organization_id, document_id, revision, pdf_path)
  values (pg_temp.key(60), pg_temp.key(10), pg_temp.key(50), 1, pg_temp.dossier_path(1)) $$,
  'the dossier reserves a PDF-only draft');
select throws_ok($$ select pg_temp.send(array[pg_temp.key(60)]) $$,
  'WAC08', null, 'a draft cannot be sent');
select throws_ok($$ select pg_temp.send(array[pg_temp.key(61)]) $$,
  'WAC08', null, 'an issued revision of a different case cannot be sent');
select is((select count(*) from public.work_accident_sendings), 0::bigint, 'a rejected selection rolls back the sending');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('documents', pg_temp.dossier_path(1)) $$,
  'a member can write the draft PDF at its revision path');
select throws_ok($$ select public.issue_work_accident_dossier(pg_temp.key(60), repeat('a', 64)) $$,
  'WAC07', null, 'a draft without a current source snapshot cannot issue through the RPC');
update public.document_revisions
set data_snapshot = jsonb_build_object('sourceState', public.work_accident_dossier_source_state(pg_temp.key(40)))
where id = pg_temp.key(60);
update public.work_accident_cases set occurred_at = occurred_at + interval '1 minute'
where id = pg_temp.key(40);
select throws_ok($$ select public.issue_work_accident_dossier(pg_temp.key(60), repeat('a', 64)) $$,
  'WAC07', null, 'a draft whose event time changed cannot issue through the RPC');
select pg_temp.snapshot_sources();
select pg_temp.act_as(null);
update public.employees set last_name = 'Mihăilă' where id = pg_temp.key(30);
select pg_temp.act_as(1);
select throws_ok($$ select public.issue_work_accident_dossier(pg_temp.key(60), repeat('a', 64)) $$,
  'WAC07', null, 'a draft cannot issue after the victim is renamed');
select pg_temp.snapshot_sources();
select pg_temp.act_as(null);
insert into public.work_accident_evidence_files
  (organization_id, client_id, case_id, original_file_name, explanation, mime_type, sha256, size_bytes, ready_at)
values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), 'schita.pdf', 'Schița locului.', 'application/pdf',
  repeat('e', 64), 1000, now());
select pg_temp.act_as(1);
select throws_ok($$ select public.issue_work_accident_dossier(pg_temp.key(60), repeat('a', 64)) $$,
  'WAC07', null, 'a draft cannot issue after a new evidence file is ready');
select pg_temp.snapshot_sources();
select pg_temp.act_as(null);
insert into public.client_documents (id, organization_id, client_id, work_accident_case_id, type_key, title, document_group)
values (pg_temp.key(52), pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), 'accident_scene_note', 'Nota', 'other');
insert into public.document_revisions (organization_id, document_id, revision, docx_path, status, issued_at, docx_sha256)
values (pg_temp.key(10), pg_temp.key(52), 1,
  pg_temp.key(10) || '/' || pg_temp.key(20) || '/' || pg_temp.key(52) || '/1.docx', 'issued', now(), repeat('a', 64));
select pg_temp.act_as(1);
select throws_ok($$ select public.issue_work_accident_dossier(pg_temp.key(60), repeat('a', 64)) $$,
  'WAC07', null, 'a draft cannot issue after a source document is issued');
select pg_temp.snapshot_sources();
select pg_temp.act_as(null);
insert into public.work_accident_commission_members (organization_id, client_id, case_id, name, job_title, role, sort_order)
values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), 'Ioana Pop', 'Inspector SSM', 'member', 0);
select pg_temp.act_as(1);
select throws_ok($$ select public.issue_work_accident_dossier(pg_temp.key(60), repeat('a', 64)) $$,
  'WAC07', null, 'a draft cannot issue after the commission changes');
select pg_temp.snapshot_sources();
select pg_temp.act_as(null);
update public.work_accident_cases set suggested_route = 'minor' where id = pg_temp.key(40);
select pg_temp.act_as(1);
select throws_ok($$ select public.issue_work_accident_dossier(pg_temp.key(60), repeat('a', 64)) $$,
  'WAC07', null, 'a draft cannot issue after the case changes route');
select pg_temp.snapshot_sources();
select pg_temp.act_as(null);
update public.work_accident_cases set minor_dossier_requested = true where id = pg_temp.key(40);
select pg_temp.act_as(1);
select throws_ok($$ select public.issue_work_accident_dossier(pg_temp.key(60), repeat('a', 64)) $$,
  'WAC07', null, 'a draft cannot issue after the ITM request for a minor dossier changes');
select pg_temp.act_as(null);
update public.work_accident_cases set suggested_route = 'commission', minor_dossier_requested = false
where id = pg_temp.key(40);
select pg_temp.act_as(1);
select pg_temp.snapshot_sources();
select lives_ok($$ select public.issue_work_accident_dossier(pg_temp.key(60), repeat('a', 64)) $$,
  'the dossier issues with a PDF hash alone');
select lives_ok($$ select pg_temp.send(array[pg_temp.key(60), pg_temp.key(60)]) $$, 'a sending records the issued revision once');
select is((select count(*) from public.work_accident_sending_documents), 1::bigint, 'the sending has one revision link');
select throws_ok($$
  insert into public.work_accident_sending_documents (organization_id, client_id, case_id, sending_id, revision_id)
  select organization_id, client_id, case_id, id, pg_temp.key(60) from public.work_accident_sendings
  $$, '42501', null, 'members cannot add links to a recorded sending');
insert into public.document_revisions (id, organization_id, document_id, revision, pdf_path)
values (pg_temp.key(62), pg_temp.key(10), pg_temp.key(50), 2, pg_temp.dossier_path(2));
insert into storage.objects (bucket_id, name) values ('documents', pg_temp.dossier_path(2));
update public.document_revisions
set data_snapshot = jsonb_build_object('sourceState', public.work_accident_dossier_source_state(pg_temp.key(40)))
where id = pg_temp.key(62);
select public.issue_work_accident_dossier(pg_temp.key(62), repeat('b', 64));
select is((select status::text from public.document_revisions where id = pg_temp.key(60)), 'superseded', 'the sent revision survives reissue');
select ok(not public.is_draft_document_path(pg_temp.dossier_path(1)), 'the original PDF cannot be replaced');
select is((select revision_id from public.work_accident_sending_documents), pg_temp.key(60), 'the sending still points to the original revision');
insert into public.document_revisions (id, organization_id, document_id, revision, pdf_path)
values (pg_temp.key(63), pg_temp.key(10), pg_temp.key(50), 3, pg_temp.dossier_path(3));
select pg_temp.act_as(null);
update public.document_revisions set created_by = pg_temp.key(2), edited_by = pg_temp.key(2)
where id = pg_temp.key(63);
insert into public.document_signed_copies
  (revision_id, organization_id, document_id, storage_path, sha256, uploaded_by, confirmed_by, confirmed_at)
values (pg_temp.key(62), pg_temp.key(10), pg_temp.key(50),
  regexp_replace(pg_temp.dossier_path(2), '\.pdf$', '.signed.pdf'), repeat('d', 64), pg_temp.key(2), pg_temp.key(2), now());
update public.clients set archived_at = now() where id = pg_temp.key(20);
select pg_temp.act_as(1);
select throws_ok($$ insert into public.document_revisions (organization_id, document_id, revision, pdf_path)
  values (pg_temp.key(10), pg_temp.key(50), 4, pg_temp.dossier_path(4)) $$,
  'CLA01', null, 'an archived client refuses dossier revisions');
select pg_temp.act_as(null);
update public.clients set archived_at = null where id = pg_temp.key(20);
select pg_temp.act_as(1);
update public.work_accident_cases set ending = 'not_work_accident', closed_at = now() where id = pg_temp.key(40);
select throws_ok($$ select public.issue_work_accident_dossier(pg_temp.key(63), repeat('c', 64)) $$,
  'WAC01', null, 'issuing cannot bypass the closed case');
select throws_ok($$ insert into public.document_revisions (organization_id, document_id, revision, pdf_path)
  values (pg_temp.key(10), pg_temp.key(50), 4, pg_temp.dossier_path(4)) $$,
  'WAC01', null, 'a closed case refuses new dossier revisions');
select ok(not public.is_draft_document_path(pg_temp.dossier_path(3)), 'the closed case freezes its draft PDF');
select pg_temp.act_as(2);
select is((select count(*) from public.work_accident_sending_documents), 0::bigint, 'another organization cannot see sending links');
select is((select count(*) from public.work_accident_training_sheet_copies(pg_temp.key(40))), 0::bigint,
  'another organization cannot see historical training-sheet paths');

select pg_temp.act_as(null);
select lives_ok($$ delete from auth.users where id = pg_temp.key(2) $$,
  'account deletion can clear actor references on a closed case');
select ok(
  (select created_by is null and edited_by is null from public.document_revisions where id = pg_temp.key(63))
  and (select uploaded_by is null and confirmed_by is null from public.document_signed_copies where revision_id = pg_temp.key(62)),
  'account deletion has cleared both the revision and the signed copy');
select * from finish();
rollback;
