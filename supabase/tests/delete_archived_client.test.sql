begin;
select plan(63);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select v.id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v.email, '', now(), '{"provider":"email"}', '{}', now(), now()
from (values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'owner-a@example.com'),
  ('dddddddd-0000-4000-8000-000000000001', 'ion@example.com'),
  ('dddddddd-0000-4000-8000-000000000002', 'elena@example.com')
) as v (id, email);

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Org A'),
  ('22222222-0000-4000-8000-000000000002', 'Org B');

insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner');

insert into public.clients (id, organization_id, legal_name, cui, stage) values
  ('c1c1c1c1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Client One', '1590082', 'client'),
  ('c1c1c1c1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'Client Two', '5022670', 'client'),
  ('c3c3c3c3-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000002', 'Client Three', '18547290', 'client');

insert into public.client_workplaces (id, organization_id, client_id, name) values
  ('a0a0a0a0-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Atelier');

insert into public.job_positions (id, organization_id, client_id, name) values
  ('b1b1b1b1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Sudor'),
  ('b1b1b1b1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000002', 'Sudor');

insert into public.job_position_equipment (organization_id, client_id, job_position_id, risk, item, quantity, duration_months) values
  ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'b1b1b1b1-0000-4000-8000-000000000001', 'Împroșcare, stropire (față, ochi)', 'Mască de sudură', 1, 24);

insert into public.job_position_risk_sheets (job_position_id, organization_id, client_id, answers) values
  ('b1b1b1b1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', '{"teamWork": true}');

insert into public.risk_evaluations (id, organization_id, client_id, kind, job_position_id) values
  ('7e000000-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'job_position', 'b1b1b1b1-0000-4000-8000-000000000001');

insert into public.risk_factors (id, organization_id, client_id, evaluation_id, component, factor_group, description, gravity_class, probability_class, sort_order) values
  ('7f000000-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', '7e000000-0000-4000-8000-000000000001', 'means_of_production', 'Factori de risc electric', 'Electrocutare', 6, 4, 0);

insert into public.risk_zones (id, organization_id, client_id, name, workplace_id) values
  ('7d000000-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Tablou electric', 'a0a0a0a0-0000-4000-8000-000000000001');

insert into public.risk_zone_factors (zone_id, factor_id, organization_id, client_id) values
  ('7d000000-0000-4000-8000-000000000001', '7f000000-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001');

insert into public.risk_zone_ignored_factors (factor_id, organization_id, client_id) values
  ('7f000000-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001');

insert into public.employees (id, organization_id, client_id, job_position_id, workplace_id, last_name, first_name, job_title, hired_at) values
  ('e1e1e1e1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'b1b1b1b1-0000-4000-8000-000000000001', 'a0a0a0a0-0000-4000-8000-000000000001', 'Popescu', 'Ion', 'Sudor', '2026-01-05'),
  ('e2e2e2e2-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000002', 'b1b1b1b1-0000-4000-8000-000000000002', null, 'Ionescu', 'Ana', 'Sudor', '2026-01-05');

insert into public.trainings (id, organization_id, client_id, domain, phase, held_on, duration_minutes, material, trainer_name, trainer_job_title) values
  ('a1a1a1a1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'ssm', 'periodic', '2026-04-10', 60, 'Material', 'Ion POP', 'Șef atelier');

insert into public.training_records (id, organization_id, client_id, training_id, phase, employee_id, occupation) values
  ('7a7a7a7a-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'a1a1a1a1-0000-4000-8000-000000000001', 'periodic', 'e1e1e1e1-0000-4000-8000-000000000001', 'Sudor');

insert into public.client_participants (id, organization_id, client_id, kind, employee_id, full_name, user_id) values
  ('88888888-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'employee', 'e1e1e1e1-0000-4000-8000-000000000001', null, 'dddddddd-0000-4000-8000-000000000001');

insert into public.signing_sessions (id, account_id, place, participant_id, channel, address, code_hash, verified_at) values
  ('5e5e5e5e-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001', 'portal', '88888888-0000-4000-8000-000000000001', 'email', 'ion@example.com', 'hash', now());

insert into public.signature_requests (id, organization_id, client_id, training_record_id, slot, signer_account_id) values
  ('9a9a9a9a-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', '7a7a7a7a-0000-4000-8000-000000000001', 'trainee', 'dddddddd-0000-4000-8000-000000000001');

insert into public.signing_session_items (session_id, position, request_id) values
  ('5e5e5e5e-0000-4000-8000-000000000001', 0, '9a9a9a9a-0000-4000-8000-000000000001');

insert into public.training_signatures (
  organization_id, client_id, training_record_id, slot, request_id, method, signer_account_id,
  signer_name, channel, address, code_sent_at, code_verified_at, digest_before, digest_after,
  certificate_serial, client_ip, user_agent, signing_session_id
) values (
  '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', '7a7a7a7a-0000-4000-8000-000000000001', 'trainee',
  '9a9a9a9a-0000-4000-8000-000000000001', 'electronic', 'dddddddd-0000-4000-8000-000000000001', 'Ion Popescu', 'email',
  'ion@example.com', now(), now(), repeat('a', 64), repeat('b', 64), '01AB', '127.0.0.1', 'pgTAP',
  '5e5e5e5e-0000-4000-8000-000000000001'
);

insert into public.client_participants (id, organization_id, client_id, kind, employee_id, full_name, user_id) values
  ('88888888-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'client_administrator', null, 'Elena Radu', 'dddddddd-0000-4000-8000-000000000002');

insert into public.signing_sessions (id, account_id, place, participant_id, channel, address, code_hash, verified_at) values
  ('5e5e5e5e-0000-4000-8000-000000000002', 'dddddddd-0000-4000-8000-000000000002', 'portal', '88888888-0000-4000-8000-000000000002', 'email', 'elena@example.com', 'hash', now());

insert into public.employee_signing_agreements (employee_id, organization_id, client_id) values
  ('e1e1e1e1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001');

insert into public.signing_session_items (session_id, position, agreement_employee_id, agreement_party) values
  ('5e5e5e5e-0000-4000-8000-000000000001', 1, 'e1e1e1e1-0000-4000-8000-000000000001', 'employee'),
  ('5e5e5e5e-0000-4000-8000-000000000002', 0, 'e1e1e1e1-0000-4000-8000-000000000001', 'employer');

create or replace function pg_temp.agreement_signature(party text, signer_name text, serial text, session text)
returns void language sql as $$
  insert into public.agreement_signatures (
    organization_id, client_id, employee_id, party, signer_account_id, signer_name, channel, address,
    code_sent_at, code_verified_at, digest_before, digest_after, certificate_serial, signing_session_id,
    storage_path, text_version
  )
  select '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'e1e1e1e1-0000-4000-8000-000000000001',
    party, s.account_id, signer_name, s.channel, s.address, now(), now(), repeat('a', 64), repeat('b', 64), serial, s.id,
    '11111111-0000-4000-8000-000000000001/signing-agreements/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/'
      || case party when 'employee' then 'v1-d.pdf' else 'v2-d.pdf' end, 2
  from public.signing_sessions s where s.id = session::uuid;
$$;

select pg_temp.agreement_signature('employee', 'Popescu Ion', '02AB', '5e5e5e5e-0000-4000-8000-000000000001');
select pg_temp.agreement_signature('employer', 'Radu Elena', '03AB', '5e5e5e5e-0000-4000-8000-000000000002');
insert into public.employee_signing_agreement_versions
  (employee_id, organization_id, client_id, text_version, state, generated_at, signed_at)
values ('e1e1e1e1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001',
  'c1c1c1c1-0000-4000-8000-000000000001', 1, 'signed_on_paper', now() - interval '1 year', now() - interval '1 year');

insert into public.signed_sheets (id, organization_id, client_id, employee_id, domain, storage_path, digest, version, row_capacity) values
  ('5d5d5d5d-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'e1e1e1e1-0000-4000-8000-000000000001', 'ssm',
   '11111111-0000-4000-8000-000000000001/signed-sheets/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/ssm-1/v2-c.pdf', repeat('c', 64), 2, 17);

insert into public.signed_sheet_rows (signed_sheet_id, client_id, row_key, training_record_id) values
  ('5d5d5d5d-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'p1', '7a7a7a7a-0000-4000-8000-000000000001');

insert into public.test_attempts (id, organization_id, client_id, employee_id, participant_id, domain, test, questions, total, score, passed, finished_at) values
  ('a7a7a7a7-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'e1e1e1e1-0000-4000-8000-000000000001', '88888888-0000-4000-8000-000000000001', 'ssm', 'hiring', '[{"text": "Ce?", "options": [{"text": "Da"}], "chosen": [0]}]', 1, 1, true, now());

insert into public.test_attempt_keys (attempt_id, key) values
  ('a7a7a7a7-0000-4000-8000-000000000001', '[[0]]');

insert into public.test_results (id, organization_id, client_id, employee_id, domain, test, taken_on, material, examiner_name, examiner_job_title, source, attempt_id) values
  ('7e7e7e7e-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'e1e1e1e1-0000-4000-8000-000000000001', 'ssm', 'hiring', '2026-10-21', 'Test la angajare', 'Ana SPECIALIST', 'Inspector SSM', 'portal', 'a7a7a7a7-0000-4000-8000-000000000001');

insert into public.test_sheets (organization_id, client_id, employee_id, test_result_id, storage_path, digest) values
  ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'e1e1e1e1-0000-4000-8000-000000000001', '7e7e7e7e-0000-4000-8000-000000000001',
   '11111111-0000-4000-8000-000000000001/test-sheets/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/7e7e7e7e-0000-4000-8000-000000000001/v1-a.pdf', repeat('a', 64));

insert into public.client_documents (id, organization_id, client_id, type_key, title) values
  ('d0d0d0d0-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'own_instructions', 'Instrucțiuni proprii'),
  ('d0d0d0d0-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000002', 'own_instructions', 'Instrucțiuni proprii');

insert into public.document_generations (id, organization_id, client_id, issue_date) values
  ('6e6e6e6e-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', '2026-10-01');

insert into public.document_revisions (organization_id, document_id, generation_id, revision, docx_path) values
  ('11111111-0000-4000-8000-000000000001', 'd0d0d0d0-0000-4000-8000-000000000001', '6e6e6e6e-0000-4000-8000-000000000001', 1,
   '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/d0d0d0d0-0000-4000-8000-000000000001/1.docx'),
  ('11111111-0000-4000-8000-000000000001', 'd0d0d0d0-0000-4000-8000-000000000002', null, 1,
   '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000002/d0d0d0d0-0000-4000-8000-000000000002/1.docx');

insert into public.imports (id, organization_id, kind, client_id, into_existing_client) values
  ('10000000-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'client', 'c1c1c1c1-0000-4000-8000-000000000001', true);

insert into public.import_files (id, import_id, organization_id, upload_path, original_file_name, mime_type, size_bytes, sha256, text_path) values
  ('f0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001',
   'Dosar/Decizie.pdf', 'Decizie.pdf', 'application/pdf', 1024, repeat('a', 64),
   '11111111-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/f0000000-0000-4000-8000-000000000001.txt');

insert into public.client_files (id, organization_id, client_id, name, original_file_name, mime_type, size_bytes, sha256, import_id, import_path) values
  ('cf000000-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Decizie', 'Decizie.pdf', 'application/pdf', 1024, repeat('a', 64),
   '10000000-0000-4000-8000-000000000001', 'Dosar/Decizie.pdf');

update public.import_files set client_file_id = 'cf000000-0000-4000-8000-000000000001'
where id = 'f0000000-0000-4000-8000-000000000001';
update public.imports set status = 'ready', started_at = now(), ready_at = now()
where id = '10000000-0000-4000-8000-000000000001';
update public.imports set status = 'confirmed', confirmed_at = now()
where id = '10000000-0000-4000-8000-000000000001';

insert into public.imports (id, organization_id, kind, client_id, into_existing_client) values
  ('10000000-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'employees', 'c1c1c1c1-0000-4000-8000-000000000001', true);

insert into public.import_files (id, import_id, organization_id, upload_path, original_file_name, mime_type, size_bytes, sha256) values
  ('f0000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001',
   'Fise.pdf', 'Fise.pdf', 'application/pdf', 2048, repeat('b', 64));

insert into public.import_page_images (import_file_id, page, size_bytes, sha256) values
  ('f0000000-0000-4000-8000-000000000002', 1, 512, repeat('c', 64));

insert into public.client_files (id, organization_id, client_id, employee_id, name, original_file_name, mime_type, size_bytes, sha256, import_id, import_file_id, import_page) values
  ('cf000000-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'e1e1e1e1-0000-4000-8000-000000000001',
   'Fise — pagina 1', 'Fise — pagina 1.jpg', 'image/jpeg', 512, repeat('c', 64), '10000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000002', 1),
  ('cf000000-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', null,
   'Fise', 'Fise.pdf', 'application/pdf', 2048, repeat('b', 64), '10000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000002', null);

update public.imports set status = 'ready', started_at = now(), ready_at = now()
where id = '10000000-0000-4000-8000-000000000002';
update public.imports set status = 'confirmed', confirmed_at = now()
where id = '10000000-0000-4000-8000-000000000002';

insert into storage.objects (bucket_id, name) values
  ('documents', '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/d0d0d0d0-0000-4000-8000-000000000001/1.docx'),
  ('documents', '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/d0d0d0d0-0000-4000-8000-000000000001/1.pdf'),
  ('documents', '11111111-0000-4000-8000-000000000001/test-sheets/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/7e7e7e7e-0000-4000-8000-000000000001/v1-a.pdf'),
  ('documents', '11111111-0000-4000-8000-000000000001/signed-sheets/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/ssm-1/v2-c.pdf'),
  ('documents', '11111111-0000-4000-8000-000000000001/signing-agreements/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/v1-d.pdf'),
  ('documents', '11111111-0000-4000-8000-000000000001/signed-sheets/c1c1c1c1-0000-4000-8000-000000000002/e2e2e2e2-0000-4000-8000-000000000001/ssm-1/v1-f.pdf'),
  ('documents', 'test-sheets/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/7e7e7e7e-0000-4000-8000-000000000001/v0-a.pdf'),
  ('documents', 'signed-sheets/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/ssm-1/v1-b.pdf'),
  ('documents', 'signing-agreements/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/v1-e.pdf'),
  ('documents', 'signed-sheets/c1c1c1c1-0000-4000-8000-000000000002/e2e2e2e2-0000-4000-8000-000000000001/ssm-1/v1-g.pdf'),
  ('documents', '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000002/d0d0d0d0-0000-4000-8000-000000000002/1.docx'),
  ('client-files', '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/cf000000-0000-4000-8000-000000000001.pdf'),
  ('imports', '11111111-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/f0000000-0000-4000-8000-000000000001.pdf'),
  ('imports', '11111111-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/f0000000-0000-4000-8000-000000000001.txt'),
  ('client-files', '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/cf000000-0000-4000-8000-000000000002.jpg'),
  ('client-files', '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/cf000000-0000-4000-8000-000000000003.pdf'),
  ('imports', '11111111-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000002/f0000000-0000-4000-8000-000000000002.pdf'),
  ('imports', '11111111-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000002/f0000000-0000-4000-8000-000000000002.page-1.jpg');

create function pg_temp.accident_key(n integer) returns uuid language sql immutable as $$
  select ('9a000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;

insert into public.work_accident_cases
  (id, organization_id, client_id, kind, occurred_at, workplace_id, description, suggested_route, start)
values (pg_temp.accident_key(1), '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001',
  'accident', now(), 'a0a0a0a0-0000-4000-8000-000000000001', 'S-a produs o cădere.', 'commission', 'event');

insert into public.work_accident_commission_members (organization_id, client_id, case_id, name, job_title, role, sort_order)
select organization_id, client_id, id, 'Ana Ilie', 'Coordonator', 'chair', 0
from public.work_accident_cases where id = pg_temp.accident_key(1);

insert into public.work_accident_statements (id, organization_id, client_id, case_id, employee_id, role)
select pg_temp.accident_key(2), organization_id, client_id, id, 'e1e1e1e1-0000-4000-8000-000000000001', 'witness'
from public.work_accident_cases where id = pg_temp.accident_key(1);
insert into public.signing_session_items (session_id, position, statement_id, statement_party, statement_digest)
values ('5e5e5e5e-0000-4000-8000-000000000001', 2, pg_temp.accident_key(2), 'declarant', repeat('a', 64));
insert into public.work_accident_statement_signatures
  (organization_id, client_id, case_id, statement_id, party, document, storage_path, printed_data,
   signer_account_id, signer_name, channel, address, code_sent_at, code_verified_at, digest_before,
   digest_after, certificate_serial, signing_session_id)
select s.organization_id, s.client_id, s.case_id, s.id, 'declarant', 'statement',
  s.storage_prefix || '/signed-0a1b2c3d.pdf', '{}', x.account_id, 'Ion Popescu', x.channel, x.address,
  x.code_sent_at, x.verified_at, repeat('a', 64), repeat('b', 64), '01AB', x.id
from public.work_accident_statements s
cross join public.signing_sessions x
where s.id = pg_temp.accident_key(2) and x.id = '5e5e5e5e-0000-4000-8000-000000000001';

insert into public.client_documents (id, organization_id, client_id, type_key, title, document_group,
  work_accident_case_id, work_accident_statement_id)
select pg_temp.accident_key(3), organization_id, client_id, 'accident_statement', 'Declarație', 'other', case_id, id
from public.work_accident_statements where id = pg_temp.accident_key(2);
insert into public.document_revisions (organization_id, document_id, revision, docx_path)
select organization_id, id, 1, organization_id || '/' || client_id || '/' || id || '/1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.docx'
from public.client_documents where id = pg_temp.accident_key(3);

insert into public.work_accident_evidence_files
  (id, organization_id, client_id, case_id, original_file_name, explanation, mime_type, sha256, size_bytes)
select pg_temp.accident_key(4), organization_id, client_id, id, 'Notă.pdf', 'Rampa', 'application/pdf', repeat('a', 64), 8
from public.work_accident_cases where id = pg_temp.accident_key(1);
insert into storage.objects (bucket_id, name)
select 'client-files', storage_path from public.work_accident_evidence_files where id = pg_temp.accident_key(4)
union all select 'work-accident-statements', signed_pdf_path from public.work_accident_statements where id = pg_temp.accident_key(2)
union all select 'documents', docx_path from public.document_revisions where document_id = pg_temp.accident_key(3);
update public.work_accident_evidence_files set ready_at = now() where id = pg_temp.accident_key(4);

insert into public.work_accident_sendings (id, organization_id, client_id, case_id, step, sent_on, recipient, channel)
select pg_temp.accident_key(5), organization_id, client_id, id, 'communication', current_date, 'ITM București', 'online_form'
from public.work_accident_cases where id = pg_temp.accident_key(1);
insert into public.work_accident_sending_files (organization_id, client_id, case_id, sending_id, evidence_file_id)
select organization_id, client_id, case_id, id, pg_temp.accident_key(4)
from public.work_accident_sendings where id = pg_temp.accident_key(5);
update public.work_accident_cases set ending = 'registered', closed_at = now() where id = pg_temp.accident_key(1);

select is(
  (select state from public.employee_signing_agreements where employee_id = 'e1e1e1e1-0000-4000-8000-000000000001'),
  'signed_electronically',
  'the employee''s agreement is signed electronically by both parties'
);

savepoint forged_delete;
set local role service_role;
set local app.deleting_archived_client = 'c1c1c1c1-0000-4000-8000-000000000001';
select throws_ok(
  $$ delete from public.work_accident_statement_signatures where statement_id = pg_temp.accident_key(2) $$,
  'SIG06', null, 'a direct service delete cannot bypass signature protection by setting the client ID'
);
rollback to forged_delete;

update public.clients set archived_at = now()
where id in ('c1c1c1c1-0000-4000-8000-000000000001', 'c3c3c3c3-0000-4000-8000-000000000003');

create or replace function pg_temp.act_as(user_id text)
returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'app_metadata', '{"provider":"email"}'::jsonb)::text, true);
$$;

create or replace function pg_temp.act_as_postgres()
returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
$$;

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok(
  $$ select * from public.delete_archived_client('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001') $$,
  '42501', null,
  'a member cannot call it, even an owner: the API decides who may'
);
select pg_temp.act_as_postgres();

set constraints all immediate;
set constraints public.client_documents_work_accident_statement deferred;

savepoint recording;
insert into private.file_backup_deployment values (true);

create temp table history as
select file_role, revision, path, private.register_file_backup(
  organization_id, file_role, id::text, revision, path, digest, 100, 'application/pdf'
) as version_id
from (
  select organization_id, 'signed-sheet' as file_role, id, version as revision, storage_path as path, digest
  from public.signed_sheets
  union all
  select organization_id, 'signed-sheet', id, 1, replace(storage_path, 'v2-c.pdf', 'v1-b.pdf'), repeat('b', 64)
  from public.signed_sheets
  union all
  select organization_id, 'test-sheet', id, version, storage_path, digest from public.test_sheets
  union all
  select organization_id, 'signing-agreement', id, case party when 'employee' then 1 else 2 end,
    storage_path, digest_after from public.agreement_signatures
) versions;

insert into storage.objects (bucket_id, name)
select 'documents', path from history where file_role = 'signed-sheet' and revision = 1;

select private.register_file_backup('22222222-0000-4000-8000-000000000002', 'signed-sheet', id::text, version,
  replace(storage_path, organization_id::text, '22222222-0000-4000-8000-000000000002'), digest, 100, 'application/pdf')
from public.signed_sheets;
insert into storage.objects (bucket_id, name)
select bucket, path from private.file_backup_versions where organization_id = '22222222-0000-4000-8000-000000000002';

select ok(public.complete_file_backup(h.version_id, c.claim_token), 'the current sheet verifies first')
from history h cross join lateral public.claim_file_backup(h.version_id) c
where h.file_role = 'signed-sheet' and h.revision = 2;

create temp table expired as
select h.version_id, c.claim_token from history h cross join lateral public.claim_file_backup(h.version_id) c
where h.file_role = 'signed-sheet' and h.revision = 1;
update private.file_backup_versions set claim_until = now() - interval '1 minute'
where version_id in (select version_id from expired);

select private.register_file_backup(organization_id, 'client-file', id::text, 1, storage_path, sha256, size_bytes, mime_type)
from public.client_files where id = 'cf000000-0000-4000-8000-000000000001';
select is(c.status, 'claimed', 'a client file has an active lease during the sweep')
from private.file_backup_versions v cross join lateral public.claim_file_backup(v.version_id) c
where v.file_role = 'client-file';
select private.register_file_backup(organization_id, 'signed', id::text, 1, signed_pdf_path, repeat('b', 64), 100, 'application/pdf')
from public.work_accident_statements where id = pg_temp.accident_key(2);
select private.register_file_backup(organization_id, 'draft-word', id::text, 1, docx_path, repeat('c', 64), 100, 'application/msword')
from public.document_revisions where document_id = pg_temp.accident_key(3);

select private.register_file_backup(organization_id, 'issued-word', id::text, 1, docx_path, repeat('c', 64), 100, 'application/msword')
from public.document_revisions where document_id = pg_temp.accident_key(3);
select ok(public.complete_file_backup(v.version_id, c.claim_token), 'the issued role can verify before its draft')
from private.file_backup_versions v cross join lateral public.claim_file_backup(v.version_id) c
where v.file_role = 'issued-word';

savepoint restored;
delete from private.file_backup_deployment;
create temp table restored_removable as
select * from public.delete_archived_client('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001');
select is_empty(
  $$ select from restored_removable join private.file_backup_versions using (bucket, path) where verified_at is null $$,
  'a restored ledger still withholds pending objects without a recording marker'
);
select is_empty($$ select from private.deferred_file_removals $$, 'a restore cannot schedule cleanup');
select is_empty($$ select from private.file_backup_retirements $$, 'a restore cannot record retirement');
rollback to restored;

alter table private.deferred_file_removals add constraint refuse_removal check (false);
select throws_ok(
  $$ select * from public.delete_archived_client('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001') $$,
  '23514', null, 'a failed removal request aborts deletion'
);
select is_empty($$ select from private.file_backup_retirements $$, 'failed deletion leaves all versions live');
alter table private.deferred_file_removals drop constraint refuse_removal;

set local role service_role;
create temp table removable as
select * from public.delete_archived_client('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001');
reset role;

select is_empty(
  $$ select from pg_locks
     where pid = pg_backend_pid() and mode in ('ShareLock', 'ShareRowExclusiveLock', 'ExclusiveLock', 'AccessExclusiveLock')
       and relation in ('public.work_accident_cases'::regclass, 'public.work_accident_evidence_files'::regclass,
         'public.work_accident_sending_files'::regclass, 'public.work_accident_statements'::regclass,
         'public.work_accident_statement_signatures'::regclass) $$,
  'deleting a client holds no table lock that blocks unrelated accident writes'
);
select is(nullif(current_setting('app.deleting_archived_client', true), ''), null::text,
  'the exception ends when the deletion returns');

select is_empty($$ select from public.clients where id = 'c1c1c1c1-0000-4000-8000-000000000001' $$,
  'pending copies do not keep the client visible');
select is((select count(*) from audit.events where action = 'client_deleted'
  and row_id = 'c1c1c1c1-0000-4000-8000-000000000001'), 1::bigint, 'one deletion is audited');
select set_eq(
  $$ select version_id from private.file_backup_retirements where reason = 'deleted' $$,
  $$ select version_id from history
     union all select version_id from private.file_backup_versions
     where file_role in ('client-file', 'signed', 'draft-word', 'issued-word') $$,
  'client files, statements, document revisions and all signature versions retire, even the absent PDF'
);
select is_empty(
  $$ select from removable join private.file_backup_versions using (bucket, path) where verified_at is null $$,
  'no unverified path reaches the API, including the previous sheet with an expired lease'
);
select is((select count(*) from removable r join history h using (path)
  where h.file_role = 'signed-sheet' and h.revision = 2), 1::bigint,
  'verification before deletion releases the current sheet');
select set_eq(
  $$ select organization_id, bucket, path from private.deferred_file_removals $$,
  $$ select v.organization_id, v.bucket, v.path from private.file_backup_versions v
     join storage.objects o on o.bucket_id = v.bucket and o.name = v.path
     where v.verified_at is null and v.organization_id = '11111111-0000-4000-8000-000000000001' $$,
  'the sweep defers every pending object across documents, client files and statements'
);
select is_empty(
  $$ select from removable where path like '22222222-0000-4000-8000-000000000002/%' $$,
  'another organization with matching source and client IDs keeps its files'
);
select is((select count(*) from removable where bucket = 'imports'), 4::bigint,
  'unprotected imports remain removable with recording enabled');
select throws_ok(
  $$ select * from public.delete_archived_client('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001') $$,
  'P0002', null, 'a repeated delete still reports a missing client'
);
select ok(not public.complete_file_backup(version_id, claim_token), 'an expired lease cannot release the source')
from expired;
create temp table reclaimed as
select e.version_id, c.claim_token, c.manifest->>'path' as path
from expired e cross join lateral public.claim_file_backup(e.version_id) c;
grant file_backup_copier to postgres;
set local role file_backup_copier;
select name as readable from storage.objects where bucket_id = 'documents' \gset
reset role;
select is(:'readable', (select path from reclaimed), 'the copier can still read the previous sheet after deletion');
select ok(public.complete_file_backup(version_id, claim_token), 'a new lease can verify after deletion')
from reclaimed;
select is_empty(
  $$ select from private.file_backup_versions v join reclaimed r on r.path = v.path
     where v.bucket = 'documents' and v.verified_at is null $$,
  'verification releases the hold'
);
select is((select count(*) from private.deferred_file_removals join reclaimed using (path)), 1::bigint,
  'completion leaves the removal intent for the cleanup runner');

rollback to recording;
select is_empty($$ select from private.file_backup_retirements $$, 'rolling back deletion undoes retirement');
select is_empty($$ select from private.deferred_file_removals $$, 'rolling back deletion undoes deferred removal');

set local role service_role;

select throws_ok(
  $$ select * from public.delete_archived_client('11111111-0000-4000-8000-000000000001', 'c3c3c3c3-0000-4000-8000-000000000003') $$,
  'P0002', null,
  'another organization''s client is not there'
);

select throws_ok(
  $$ select * from public.delete_archived_client('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000002') $$,
  'CLA02', null,
  'an active client is archived first'
);

create temporary table deleted_objects as
select * from public.delete_archived_client('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001');

reset role;

select is_empty($$ select from private.file_backup_retirements $$, 'disabled deletion creates no retirements');
select is_empty($$ select from private.deferred_file_removals $$, 'disabled deletion leaves no cleanup work');

select results_eq(
  $$ select bucket, path from deleted_objects order by 1, 2 $$,
  $$ values
    ('client-files', '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/cf000000-0000-4000-8000-000000000001.pdf'),
    ('client-files', '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/cf000000-0000-4000-8000-000000000002.jpg'),
    ('client-files', '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/cf000000-0000-4000-8000-000000000003.pdf'),
    ('client-files', '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/work-accidents/9a000000-0000-4000-8000-000000000001/9a000000-0000-4000-8000-000000000004'),
    ('documents', '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/9a000000-0000-4000-8000-000000000003/1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.docx'),
    ('documents', '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/d0d0d0d0-0000-4000-8000-000000000001/1.docx'),
    ('documents', '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/d0d0d0d0-0000-4000-8000-000000000001/1.pdf'),
    ('documents', '11111111-0000-4000-8000-000000000001/signed-sheets/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/ssm-1/v2-c.pdf'),
    ('documents', '11111111-0000-4000-8000-000000000001/signing-agreements/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/v1-d.pdf'),
    ('documents', '11111111-0000-4000-8000-000000000001/test-sheets/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/7e7e7e7e-0000-4000-8000-000000000001/v1-a.pdf'),
    ('documents', 'signed-sheets/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/ssm-1/v1-b.pdf'),
    ('documents', 'signing-agreements/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/v1-e.pdf'),
    ('documents', 'test-sheets/c1c1c1c1-0000-4000-8000-000000000001/e1e1e1e1-0000-4000-8000-000000000001/7e7e7e7e-0000-4000-8000-000000000001/v0-a.pdf'),
    ('imports', '11111111-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/f0000000-0000-4000-8000-000000000001.pdf'),
    ('imports', '11111111-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/f0000000-0000-4000-8000-000000000001.txt'),
    ('imports', '11111111-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000002/f0000000-0000-4000-8000-000000000002.page-1.jpg'),
    ('imports', '11111111-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000002/f0000000-0000-4000-8000-000000000002.pdf'),
    ('work-accident-statements', '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/work-accidents/9a000000-0000-4000-8000-000000000001/statements/9a000000-0000-4000-8000-000000000002/signed-0a1b2c3d.pdf') $$,
  'the client''s objects are returned, unrecorded earlier versions too, under its organization or under their kind as older evidence is, and no other client''s'
);

select is((select count(*) from public.clients where id = 'c1c1c1c1-0000-4000-8000-000000000001'), 0::bigint, 'the client is gone');
select is((select count(*) from public.work_accident_cases where id = pg_temp.accident_key(1)), 0::bigint, 'its communicated case is gone');
select is((select count(*) from public.work_accident_commission_members where case_id = pg_temp.accident_key(1)), 0::bigint, 'its commission is gone');
select is((select count(*) from public.work_accident_statements where id = pg_temp.accident_key(2)), 0::bigint, 'its signed statement is gone');
select is((select count(*) from public.work_accident_evidence_files where id = pg_temp.accident_key(4)), 0::bigint, 'its locked evidence is gone');
select is((select count(*) from public.work_accident_sending_files where sending_id = pg_temp.accident_key(5)), 0::bigint, 'its evidence links are gone');
select is((select count(*) from public.document_revisions where document_id = pg_temp.accident_key(3)), 0::bigint, 'its case document revisions are gone');
select is((select count(*) from public.client_workplaces where client_id = 'c1c1c1c1-0000-4000-8000-000000000001'), 0::bigint, 'its workplaces are gone');
select is((select count(*) from public.job_position_equipment where client_id = 'c1c1c1c1-0000-4000-8000-000000000001'), 0::bigint, 'its equipment is gone');
select is((select count(*) from public.risk_zones where client_id = 'c1c1c1c1-0000-4000-8000-000000000001'), 0::bigint, 'its risk zones are gone, with their links');
select is((select count(*) from public.risk_zone_ignored_factors where client_id = 'c1c1c1c1-0000-4000-8000-000000000001'), 0::bigint, 'its ignored zone suggestions are gone with its factors');
select is((select count(*) from public.employees where client_id = 'c1c1c1c1-0000-4000-8000-000000000001'), 0::bigint, 'its employees are gone');
select is((select count(*) from public.training_signatures where client_id = 'c1c1c1c1-0000-4000-8000-000000000001'), 0::bigint, 'its training signatures are gone');
select is((select count(*) from public.test_attempt_keys where attempt_id = 'a7a7a7a7-0000-4000-8000-000000000001'), 0::bigint, 'its finished tests are gone');
select is((select count(*) from public.client_documents where client_id = 'c1c1c1c1-0000-4000-8000-000000000001'), 0::bigint, 'its documents are gone');
select is((select count(*) from public.client_files where client_id = 'c1c1c1c1-0000-4000-8000-000000000001'), 0::bigint, 'its files are gone');
select is((select count(*) from public.imports where id = '10000000-0000-4000-8000-000000000001'), 0::bigint, 'its import is gone, with its files');
select is((select count(*) from public.import_page_images where import_file_id = 'f0000000-0000-4000-8000-000000000002'), 0::bigint, 'its employee import is gone, with the pages it split a PDF into');
select is((select count(*) from public.signing_sessions where id = '5e5e5e5e-0000-4000-8000-000000000001'), 0::bigint, 'its participants'' signing sessions are gone');
select is((select count(*) from public.agreement_signatures where client_id = 'c1c1c1c1-0000-4000-8000-000000000001'), 0::bigint, 'its agreement signatures are gone');
select is((select count(*) from public.employee_signing_agreements where client_id = 'c1c1c1c1-0000-4000-8000-000000000001'), 0::bigint, 'its agreements signed electronically are gone');
select is((select count(*) from public.employee_signing_agreement_versions where client_id = 'c1c1c1c1-0000-4000-8000-000000000001'), 0::bigint, 'with the agreements they replaced');
select is((select count(*) from public.signed_sheets where client_id = 'c1c1c1c1-0000-4000-8000-000000000001'), 0::bigint, 'its signed sheets are gone');
select is((select count(*) from public.signed_sheet_rows where client_id = 'c1c1c1c1-0000-4000-8000-000000000001'), 0::bigint, 'with their rows');

select is(
  (select count(*) from public.employees where client_id = 'c1c1c1c1-0000-4000-8000-000000000002')
    + (select count(*) from public.client_documents where client_id = 'c1c1c1c1-0000-4000-8000-000000000002'),
  2::bigint,
  'another client of the organization keeps its rows'
);

select is(
  (select count(*) from pg_trigger
   where tgname in (
     'training_signatures_written_once', 'agreement_signatures_written_once',
     'test_sheet_signatures_written_once', 'test_sheets_kept', 'test_attempts_frozen',
     'test_attempt_keys_frozen', 'test_results_protect_from_attempt',
     'employee_signing_agreements_retain_recorded', 'work_accident_cases_protect_state',
     'work_accident_cases_remove_document_rows', 'work_accident_evidence_verify_state', 'protect_statement'
   ) and tgenabled = 'O'),
  12::bigint,
  'the evidence triggers are enabled again'
);

select ok(
  exists (select 1 from storage.objects where bucket_id = 'documents' and name like '%/c1c1c1c1-0000-4000-8000-000000000001/%'),
  'the objects stay for the API to remove through Storage'
);

-- The signer's identity outlives the client and goes with the account: the end-to-end flows
-- delete their accounts last and rely on it.
insert into public.signing_identities (account_id, subject_name, certificate_pem, certificate_serial, private_key_encrypted, not_before, not_after) values
  ('dddddddd-0000-4000-8000-000000000001', 'Popescu Ion', 'PEM', '01AB', '\x00', now(), now() + interval '2 years');
select lives_ok(
  $$ delete from auth.users where id = 'dddddddd-0000-4000-8000-000000000001' $$,
  'once the client is gone, its signer''s account is deleted'
);
select is(
  (select count(*) from public.signing_identities where account_id = 'dddddddd-0000-4000-8000-000000000001'),
  0::bigint,
  'with its signing identity'
);

select * from finish();
rollback;
