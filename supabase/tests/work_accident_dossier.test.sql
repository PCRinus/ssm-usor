begin;
select plan(19);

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
values ('2026-10-25T21:59:59Z', 'insert', 'signed_sheets', pg_temp.key(70), pg_temp.key(10), '{"version":[null,1]}', 'database'),
  ('2026-10-25T22:00:00Z', 'update', 'signed_sheets', pg_temp.key(70), pg_temp.key(10), '{"version":[1,2]}', 'database');
insert into storage.objects (bucket_id, name, created_at)
select 'documents', left(storage_path, length(storage_path) - length('v2-new.pdf')) || 'v1-old.pdf', '2026-10-25T21:58:00Z'
from public.signed_sheets where id = pg_temp.key(70);

select pg_temp.act_as(1);
select ok((select storage_path from public.work_accident_training_sheet_copies(pg_temp.key(40)))
  like '%/ssm-1/v1-old.pdf', 'the sheet is taken before Bucharest midnight on the event day');
select lives_ok($$ insert into public.document_revisions (id, organization_id, document_id, revision, pdf_path)
  values (pg_temp.key(60), pg_temp.key(10), pg_temp.key(50), 1, pg_temp.dossier_path(1)) $$,
  'the dossier reserves a PDF-only draft');
select throws_ok($$ select pg_temp.send(array[pg_temp.key(60)]) $$,
  'WAC06', null, 'a draft cannot be sent');
select throws_ok($$ select pg_temp.send(array[pg_temp.key(61)]) $$,
  'WAC06', null, 'an issued revision of a different case cannot be sent');
select is((select count(*) from public.work_accident_sendings), 0::bigint, 'a rejected selection rolls back the sending');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('documents', pg_temp.dossier_path(1)) $$,
  'a member can write the draft PDF at its revision path');
select ok(public.lock_work_accident_document(pg_temp.key(50), pg_temp.key(80)), 'a case document write takes the lease');
select ok(not public.lock_work_accident_document(pg_temp.key(50), pg_temp.key(81)), 'a competing write cannot take the lease');
select public.unlock_work_accident_document(pg_temp.key(50), pg_temp.key(80));
select ok(public.lock_work_accident_document(pg_temp.key(50), pg_temp.key(81)), 'a retry takes the released lease');
select public.unlock_work_accident_document(pg_temp.key(50), pg_temp.key(81));
select lives_ok($$ select public.issue_work_accident_dossier(pg_temp.key(60), repeat('a', 64)) $$,
  'the dossier issues with a PDF hash alone');
select lives_ok($$ select pg_temp.send(array[pg_temp.key(60), pg_temp.key(60)]) $$, 'a sending records the issued revision once');
select is((select count(*) from public.work_accident_sending_documents), 1::bigint, 'the sending has one revision link');
insert into public.document_revisions (id, organization_id, document_id, revision, pdf_path)
values (pg_temp.key(62), pg_temp.key(10), pg_temp.key(50), 2, pg_temp.dossier_path(2));
insert into storage.objects (bucket_id, name) values ('documents', pg_temp.dossier_path(2));
select public.issue_work_accident_dossier(pg_temp.key(62), repeat('b', 64));
select is((select status::text from public.document_revisions where id = pg_temp.key(60)), 'superseded', 'the sent revision survives reissue');
select ok(not public.is_draft_document_path(pg_temp.dossier_path(1)), 'the original PDF cannot be replaced');
select is((select revision_id from public.work_accident_sending_documents), pg_temp.key(60), 'the sending still points to the original revision');
insert into public.document_revisions (id, organization_id, document_id, revision, pdf_path)
values (pg_temp.key(63), pg_temp.key(10), pg_temp.key(50), 3, pg_temp.dossier_path(3));
update public.work_accident_cases set ending = 'not_work_accident', closed_at = now() where id = pg_temp.key(40);
select throws_ok($$ select public.issue_work_accident_dossier(pg_temp.key(63), repeat('c', 64)) $$,
  'WAC01', null, 'issuing cannot bypass the closed case');
select ok(not public.is_draft_document_path(pg_temp.dossier_path(3)), 'the closed case freezes its draft PDF');
select pg_temp.act_as(2);
select is((select count(*) from public.work_accident_sending_documents), 0::bigint, 'another organization cannot see sending links');
select is((select count(*) from public.work_accident_training_sheet_copies(pg_temp.key(40))), 0::bigint,
  'another organization cannot see historical training-sheet paths');

select * from finish();
rollback;
