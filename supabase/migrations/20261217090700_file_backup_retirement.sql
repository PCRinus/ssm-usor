create table private.file_backup_retirements (
  version_id uuid primary key references private.file_backup_versions (version_id),
  reason text not null check (reason in ('replaced', 'deleted')),
  retired_at timestamptz not null check (isfinite(retired_at))
);

create table private.deferred_file_removals (
  organization_id uuid not null,
  bucket text not null,
  path text not null check (split_part(path, '/', 1) = organization_id::text),
  requested_at timestamptz not null default clock_timestamp(),
  primary key (bucket, path)
);

revoke all on private.file_backup_retirements, private.deferred_file_removals
  from public, anon, authenticated, service_role;

create index file_backup_unverified_source_idx on private.file_backup_versions (bucket, path)
  where verified_at is null;

drop index private.file_backup_claimed_path_idx;

create or replace function private.claimed_backup_source(p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from private.file_backup_deployment)
    and exists (
      select from private.file_backup_versions
      where bucket = p_bucket and path = p_path and verified_at is null
        and claim_token is not null and claim_until > statement_timestamp()
    );
$$;

-- The current row no longer names earlier PDFs. Even a missing Storage object
-- must have its retirement recorded against the original source identity.
create function private.retire_deleted_files()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  deleted_at timestamptz := clock_timestamp();
begin
  if exists (select from private.file_backup_deployment) then
    insert into private.file_backup_retirements (version_id, reason, retired_at)
    select v.version_id, 'deleted', deleted_at
    from private.file_backup_versions v
    where v.organization_id = old.organization_id and v.file_role = any(tg_argv)
      and v.source_id = old.id::text
    on conflict (version_id) do nothing;
  end if;
  return null;
end;
$$;

revoke all on function private.retire_deleted_files from public, anon, authenticated, service_role;

create trigger retire_signed_sheet_files after delete on public.signed_sheets
  for each row execute function private.retire_deleted_files('signed-sheet');
create trigger retire_test_sheet_files after delete on public.test_sheets
  for each row execute function private.retire_deleted_files('test-sheet');
create trigger retire_agreement_files after delete on public.agreement_signatures
  for each row execute function private.retire_deleted_files('signing-agreement');

create or replace function public.delete_archived_client(p_organization_id uuid, p_client_id uuid)
returns table (bucket text, path text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client public.clients;
  v_imports uuid[];
  v_documents uuid[];
  v_buckets text[];
  v_paths text[];
begin
  select c.* into v_client
  from public.clients c
  where c.id = p_client_id and c.organization_id = p_organization_id
  for update;
  if not found then
    raise exception 'No such client.' using errcode = 'P0002';
  end if;
  if v_client.archived_at is null then
    raise exception 'Only an archived client is deleted.' using errcode = 'CLA02';
  end if;

  -- The client's legal name and CUI name the company, not a person, and nothing else will once
  -- its row is gone.
  insert into audit.events (action, table_name, row_id, organization_id, details, actor_id, impersonating_user_id, source)
  select 'client_deleted', 'clients', v_client.id, v_client.organization_id,
    jsonb_build_object('legal_name', v_client.legal_name, 'cui', v_client.cui),
    a.actor_id, a.impersonating_user_id, a.source
  from audit.current_actor() as a;
  perform set_config('audit.suppressed', 'delete_archived_client', true);

  select coalesce(array_agg(i.id), '{}') into v_imports
  from public.imports i where i.client_id = p_client_id;
  select coalesce(array_agg(d.id), '{}') into v_documents
  from public.client_documents d where d.client_id = p_client_id;

  select coalesce(array_agg(recorded.bucket), '{}'), coalesce(array_agg(recorded.path), '{}')
  into v_buckets, v_paths
  from (
    select 'documents' as bucket, p as path
    from (
      select r.docx_path from public.document_revisions r where r.document_id = any (v_documents)
      union all select r.pdf_path from public.document_revisions r where r.document_id = any (v_documents)
      union all select s.storage_path from public.document_signed_copies s where s.document_id = any (v_documents)
      union all select s.storage_path from public.signed_sheets s where s.client_id = p_client_id
      union all select s.storage_path from public.test_sheets s where s.client_id = p_client_id
      union all select a.storage_path from public.employee_signing_agreements a where a.client_id = p_client_id
      union all select a.storage_path from public.agreement_signatures a where a.client_id = p_client_id
    ) as rows (p)
    where p is not null
    union all
    select 'client-files', f.storage_path from public.client_files f where f.client_id = p_client_id
    union all
    select 'client-files', f.storage_path from public.work_accident_evidence_files f where f.client_id = p_client_id
    union all
    select 'work-accident-statements', v.p
    from public.work_accident_statements s
    cross join lateral (values (s.id_photo_path), (s.signed_pdf_path), (s.signature_evidence_path),
      (s.typed_copy_path), (s.paper_original_path)) as v (p)
    where s.client_id = p_client_id and v.p is not null
    union all
    select 'imports', v.p
    from public.import_files f
    cross join lateral (values (f.storage_path), (f.text_path), (f.derived_path)) as v (p)
    where f.import_id = any (v_imports) and v.p is not null
  ) as recorded;

  -- The evidence of a signature, a finished test and a sheet is never deleted otherwise. The
  -- triggers are disabled inside this transaction only, and the foreign keys still refuse a row
  -- this function forgot.
  alter table public.training_signatures disable trigger training_signatures_written_once;
  alter table public.agreement_signatures disable trigger agreement_signatures_written_once;
  alter table public.work_accident_statement_signatures disable trigger work_accident_statement_signatures_written_once;
  alter table public.test_sheet_signatures disable trigger test_sheet_signatures_written_once;
  alter table public.test_sheets disable trigger test_sheets_kept;
  alter table public.test_attempts disable trigger test_attempts_frozen;
  alter table public.test_attempt_keys disable trigger test_attempt_keys_frozen;
  alter table public.test_results disable trigger test_results_protect_from_attempt;
  alter table public.employee_signing_agreements disable trigger employee_signing_agreements_retain_recorded;

  alter table public.work_accident_cases disable trigger work_accident_cases_protect_state;
  alter table public.work_accident_cases disable trigger work_accident_cases_remove_document_rows;
  alter table public.work_accident_evidence_files disable trigger work_accident_evidence_verify_state;
  alter table public.work_accident_evidence_files disable trigger touch_open_case;
  alter table public.work_accident_sending_files disable trigger touch_open_case;
  alter table public.work_accident_statements disable trigger protect_statement;

  delete from public.training_signatures where client_id = p_client_id;
  delete from public.test_sheet_signatures where client_id = p_client_id;
  delete from public.agreement_signatures where client_id = p_client_id;
  delete from public.work_accident_statement_signatures where client_id = p_client_id;
  delete from public.signed_sheet_rows where client_id = p_client_id;
  delete from public.signed_sheets where client_id = p_client_id;
  delete from public.signature_requests where client_id = p_client_id;
  delete from public.test_sheets where client_id = p_client_id;
  delete from public.test_results where client_id = p_client_id;
  delete from public.test_attempts where client_id = p_client_id;
  delete from public.training_records where client_id = p_client_id;
  delete from public.trainings where client_id = p_client_id;
  delete from public.participant_invitations where client_id = p_client_id;
  delete from public.client_participants where client_id = p_client_id;
  delete from public.employee_signing_agreements where client_id = p_client_id;

  delete from public.service_contract_sends where document_id = any (v_documents);
  delete from public.document_signed_copies where document_id = any (v_documents);
  delete from public.document_revisions where document_id = any (v_documents);
  delete from public.client_documents where client_id = p_client_id;
  delete from public.document_generations where client_id = p_client_id;
  delete from public.regeneration_job_items where client_id = p_client_id;

  delete from public.work_accident_sending_files where client_id = p_client_id;
  delete from public.work_accident_evidence_files where client_id = p_client_id;
  delete from public.work_accident_cases where client_id = p_client_id;

  delete from public.risk_zones where client_id = p_client_id;
  delete from public.prevention_measures where client_id = p_client_id;
  delete from public.risk_factors where client_id = p_client_id;
  delete from public.risk_evaluations where client_id = p_client_id;
  delete from public.job_position_equipment where client_id = p_client_id;
  delete from public.job_position_instructions where client_id = p_client_id;

  -- Client files first: deleting an import file would clear a page file's link to it, which
  -- client_files_import_page_of_file refuses.
  delete from public.client_files where client_id = p_client_id;
  delete from public.import_files where import_id = any (v_imports);
  delete from public.imports where id = any (v_imports);

  delete from public.client_responsible_persons where client_id = p_client_id;
  update public.clients set legal_representative_employee_id = null where id = p_client_id;
  delete from public.employees where client_id = p_client_id;
  delete from public.fire_buildings where client_id = p_client_id;
  delete from public.fire_equipment where client_id = p_client_id;
  delete from public.fire_installations where client_id = p_client_id;
  delete from public.fire_maintenance_items where client_id = p_client_id;
  delete from public.fire_substances where client_id = p_client_id;
  delete from public.client_fire_safety where client_id = p_client_id;
  delete from public.job_positions where client_id = p_client_id;
  delete from public.client_workplaces where client_id = p_client_id;
  delete from public.client_owner_notes where client_id = p_client_id;
  delete from public.service_contracts where client_id = p_client_id;
  delete from public.clients where id = p_client_id;

  alter table public.training_signatures enable trigger training_signatures_written_once;
  alter table public.agreement_signatures enable trigger agreement_signatures_written_once;
  alter table public.work_accident_statement_signatures enable trigger work_accident_statement_signatures_written_once;
  alter table public.test_sheet_signatures enable trigger test_sheet_signatures_written_once;
  alter table public.test_sheets enable trigger test_sheets_kept;
  alter table public.test_attempts enable trigger test_attempts_frozen;
  alter table public.test_attempt_keys enable trigger test_attempt_keys_frozen;
  alter table public.test_results enable trigger test_results_protect_from_attempt;
  alter table public.employee_signing_agreements enable trigger employee_signing_agreements_retain_recorded;

  alter table public.work_accident_cases enable trigger work_accident_cases_protect_state;
  alter table public.work_accident_cases enable trigger work_accident_cases_remove_document_rows;
  alter table public.work_accident_evidence_files enable trigger work_accident_evidence_verify_state;
  alter table public.work_accident_evidence_files enable trigger touch_open_case;
  alter table public.work_accident_sending_files enable trigger touch_open_case;
  -- Pending foreign-key events prevent reenabling the statement trigger.
  set constraints public.client_documents_work_accident_statement immediate;
  alter table public.work_accident_statements enable trigger protect_statement;

  perform set_config('audit.suppressed', '', true);

  -- A signed sheet and a test sheet leave every earlier version in place, which no row names.
  -- Older evidence is under its kind rather than its organization.
  return query
  with candidates as (
    select o.bucket_id::text as bucket, o.name::text as path
    from storage.objects o
    where (o.bucket_id = 'documents' and (
        o.name like p_organization_id::text || '/' || p_client_id::text || '/%'
        or o.name like p_organization_id::text || '/signed-sheets/' || p_client_id::text || '/%'
        or o.name like p_organization_id::text || '/test-sheets/' || p_client_id::text || '/%'
        or o.name like p_organization_id::text || '/signing-agreements/' || p_client_id::text || '/%'
        or o.name like 'signed-sheets/' || p_client_id::text || '/%'
        or o.name like 'test-sheets/' || p_client_id::text || '/%'
        or o.name like 'signing-agreements/' || p_client_id::text || '/%'
      ))
      or (o.bucket_id = 'client-files' and o.name like p_organization_id::text || '/' || p_client_id::text || '/%')
      or (o.bucket_id = 'work-accident-statements'
        and starts_with(o.name, p_organization_id::text || '/' || p_client_id::text || '/work-accidents/'))
      or (o.bucket_id = 'imports' and split_part(o.name, '/', 1) = p_organization_id::text
        and split_part(o.name, '/', 2) = any (v_imports::text[]))
      or (o.bucket_id, o.name) in (select * from unnest(v_buckets, v_paths))
  ), held as (
    select c.bucket, c.path from candidates c
    where exists (
      select from private.file_backup_versions v
      where v.bucket = c.bucket and v.path = c.path and v.verified_at is null
    )
  ), deferred as (
    insert into private.deferred_file_removals (organization_id, bucket, path)
    select p_organization_id, h.bucket, h.path from held h
    where exists (select from private.file_backup_deployment)
    on conflict do nothing
  )
  select c.bucket, c.path from candidates c
  where not exists (select from held h where h.bucket = c.bucket and h.path = c.path)
  order by 1, 2;
end;
$$;

comment on function public.delete_archived_client(uuid, uuid) is
  'Delete the archived client and return removable objects. Preserve the client_deleted audit event and withhold each unverified source, including prefix matches (ADR 033 and ADR 055).';
