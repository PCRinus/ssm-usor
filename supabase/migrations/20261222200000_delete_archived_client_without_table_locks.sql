-- delete_archived_client disabled the triggers that keep signature evidence with ALTER TABLE, whose
-- locks held up every organization's writes to those tables until it finished.

-- True only for the rows of the client that delete_archived_client is deleting. Members never set
-- it: PostgREST runs no SET, and as with audit.suppressed(), it counts for nothing in their
-- requests. A null here would skip the triggers below, hence the coalesce.
create function private.is_client_being_deleted(p_client_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('private.deleting_client', true) = p_client_id::text, false)
    and coalesce(current_setting('role', true), '') not in ('authenticated', 'anon');
$$;

-- A trigger's WHEN runs as whoever writes the row. The schema stays closed to them.
revoke all on function private.is_client_being_deleted(uuid) from public, anon;
grant execute on function private.is_client_being_deleted(uuid) to authenticated, service_role;

drop trigger training_signatures_written_once on public.training_signatures;
create trigger training_signatures_written_once
  before delete or update on public.training_signatures
  for each row
  when (not private.is_client_being_deleted(old.client_id))
  execute function public.protect_training_signature();

drop trigger agreement_signatures_written_once on public.agreement_signatures;
create trigger agreement_signatures_written_once
  before delete or update on public.agreement_signatures
  for each row
  when (not private.is_client_being_deleted(old.client_id))
  execute function public.protect_agreement_signature();

drop trigger work_accident_statement_signatures_written_once on public.work_accident_statement_signatures;
create trigger work_accident_statement_signatures_written_once
  before delete or update on public.work_accident_statement_signatures
  for each row
  when (not private.is_client_being_deleted(old.client_id))
  execute function public.protect_agreement_signature();

drop trigger test_sheet_signatures_written_once on public.test_sheet_signatures;
create trigger test_sheet_signatures_written_once
  before delete or update on public.test_sheet_signatures
  for each row
  when (not private.is_client_being_deleted(old.client_id))
  execute function public.protect_test_sheet_signature();

drop trigger test_sheets_kept on public.test_sheets;
create trigger test_sheets_kept
  before delete or update on public.test_sheets
  for each row
  when (not private.is_client_being_deleted(old.client_id))
  execute function public.protect_test_sheet();

drop trigger test_attempts_frozen on public.test_attempts;
create trigger test_attempts_frozen
  before delete or update on public.test_attempts
  for each row
  when (not private.is_client_being_deleted(old.client_id))
  execute function public.protect_finished_test_attempt();

drop trigger test_results_protect_from_attempt on public.test_results;
create trigger test_results_protect_from_attempt
  before delete or update on public.test_results
  for each row
  when (not private.is_client_being_deleted(old.client_id))
  execute function public.protect_test_result_from_attempt();

drop trigger employee_signing_agreements_retain_recorded on public.employee_signing_agreements;
create trigger employee_signing_agreements_retain_recorded
  before delete on public.employee_signing_agreements
  for each row
  when (not private.is_client_being_deleted(old.client_id))
  execute function public.keep_recorded_signing_agreement();

drop trigger work_accident_cases_protect_state on public.work_accident_cases;
create trigger work_accident_cases_protect_state
  before delete or update on public.work_accident_cases
  for each row
  when (not private.is_client_being_deleted(old.client_id))
  execute function public.protect_work_accident_case();

drop trigger work_accident_cases_remove_document_rows on public.work_accident_cases;
create trigger work_accident_cases_remove_document_rows
  before delete on public.work_accident_cases
  for each row
  when (not private.is_client_being_deleted(old.client_id))
  execute function public.remove_work_accident_document_rows();

-- A trigger that also fires on INSERT cannot name OLD in its WHEN, so deleting gets its own.
drop trigger work_accident_evidence_verify_state on public.work_accident_evidence_files;
create trigger work_accident_evidence_verify_state
  before insert or update on public.work_accident_evidence_files
  for each row
  execute function public.protect_work_accident_evidence();
create trigger work_accident_evidence_verify_state_on_delete
  before delete on public.work_accident_evidence_files
  for each row
  when (not private.is_client_being_deleted(old.client_id))
  execute function public.protect_work_accident_evidence();

drop trigger touch_open_case on public.work_accident_evidence_files;
create trigger touch_open_case
  before insert or update on public.work_accident_evidence_files
  for each row
  execute function public.touch_open_work_accident();
create trigger touch_open_case_on_delete
  before delete on public.work_accident_evidence_files
  for each row
  when (not private.is_client_being_deleted(old.client_id))
  execute function public.touch_open_work_accident();

drop trigger touch_open_case on public.work_accident_sending_files;
create trigger touch_open_case
  before insert or update on public.work_accident_sending_files
  for each row
  execute function public.touch_open_work_accident();
create trigger touch_open_case_on_delete
  before delete on public.work_accident_sending_files
  for each row
  when (not private.is_client_being_deleted(old.client_id))
  execute function public.touch_open_work_accident();

create or replace function public.delete_archived_client(p_organization_id uuid, p_client_id uuid)
returns table (bucket text, paths text[])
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
  -- foreign keys still refuse a row this function forgot.
  perform set_config('private.deleting_client', p_client_id::text, true);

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

  perform set_config('private.deleting_client', '', true);
  perform set_config('audit.suppressed', '', true);

  -- A signed sheet and a test sheet leave every earlier version in place, which no row names.
  -- Older evidence is under its kind rather than its organization.
  return query
  select o.bucket_id::text, array_agg(o.name::text order by o.name)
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
  group by o.bucket_id
  order by 1;
end;
$$;
