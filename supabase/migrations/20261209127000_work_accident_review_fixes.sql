alter table public.work_accident_steps
  drop constraint work_accident_steps_victim,
  add constraint work_accident_steps_victim foreign key (victim_id, case_id)
    references public.work_accident_victims (id, case_id) on delete cascade deferrable initially deferred;

grant update (registration_number, answer, answer_note) on public.work_accident_sendings to authenticated;
revoke insert on public.work_accident_sending_files from authenticated;

create or replace function public.save_work_accident(
  p_client_id uuid, p_case_id uuid, p_changes jsonb, p_victims jsonb, p_expected_updated_at timestamptz
)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_case public.work_accident_cases;
  v_changes public.work_accident_cases;
  v_victim public.work_accident_victims;
  v_person jsonb;
  v_person_id uuid;
  v_returned_on date;
  v_kept uuid[] := '{}';
  v_omitted uuid[];
begin
  if p_case_id is null then
    v_changes := jsonb_populate_record(null::public.work_accident_cases, p_changes);
    insert into public.work_accident_cases (organization_id, client_id, kind, occurred_at,
      workplace_id, outside_company_name, outside_address, exact_place, description,
      suggested_route, route_override, start, hours_worked, shifts_worked, unit_caen, ownership_form,
      scene_changed, minor_statements_taken, minor_dossier_requested, missing_person_court_ruled)
    values (public.current_organization_id(), p_client_id, v_changes.kind, v_changes.occurred_at,
      v_changes.workplace_id, v_changes.outside_company_name, v_changes.outside_address, v_changes.exact_place,
      v_changes.description, v_changes.suggested_route, v_changes.route_override, v_changes.start,
      v_changes.hours_worked, v_changes.shifts_worked, v_changes.unit_caen, v_changes.ownership_form,
      coalesce(v_changes.scene_changed, false), coalesce(v_changes.minor_statements_taken, false),
      coalesce(v_changes.minor_dossier_requested, false), coalesce(v_changes.missing_person_court_ruled, false))
    returning * into v_case;
  else
    select * into v_case from public.work_accident_cases where id = p_case_id and client_id = p_client_id for update;
    if not found then raise no_data_found; end if;
    if v_case.ending <> 'none' or v_case.deleting_at is not null then
      raise exception 'work_accident_closed' using errcode = 'WAC01';
    end if;
    if v_case.updated_at is distinct from p_expected_updated_at then
      raise exception 'work_accident_changed' using errcode = 'WAC05';
    end if;
    v_returned_on := v_case.dossier_returned_on;
    v_changes := jsonb_populate_record(v_case, p_changes);
    update public.work_accident_cases set
      kind = v_changes.kind, occurred_at = v_changes.occurred_at, workplace_id = v_changes.workplace_id,
      outside_company_name = v_changes.outside_company_name, outside_address = v_changes.outside_address,
      exact_place = v_changes.exact_place, description = v_changes.description, suggested_route = v_changes.suggested_route,
      route_override = v_changes.route_override, hours_worked = v_changes.hours_worked, shifts_worked = v_changes.shifts_worked,
      unit_caen = v_changes.unit_caen, ownership_form = v_changes.ownership_form, scene_changed = v_changes.scene_changed,
      minor_statements_taken = v_changes.minor_statements_taken, minor_dossier_requested = v_changes.minor_dossier_requested,
      missing_person_court_ruled = v_changes.missing_person_court_ruled, investigation_ended_on = v_changes.investigation_ended_on,
      dossier_returned_on = v_changes.dossier_returned_on, itm_approval_received_on = v_changes.itm_approval_received_on,
      itm_report_received_on = v_changes.itm_report_received_on
    where id = v_case.id;
    if v_returned_on is distinct from v_changes.dossier_returned_on then
      update public.work_accident_steps set completed_at = null where case_id = v_case.id and step = 'dossier_rework';
    end if;
  end if;
  if p_victims is null then return v_case.id; end if;
  select array(select v.id from public.work_accident_victims v
    where v.case_id = v_case.id and not exists (
      select 1 from jsonb_array_elements(p_victims) as person
      where (person ->> 'id')::uuid = v.id
    )) into v_omitted;
  if exists (select 1 from public.work_accident_sendings where victim_id = any (v_omitted))
    or exists (select 1 from public.work_accident_statements where victim_id = any (v_omitted))
    or exists (select 1 from public.client_documents where work_accident_victim_id = any (v_omitted))
  then
    raise exception 'work_accident_victim_in_use' using errcode = 'WAC06';
  end if;
  delete from public.work_accident_victims where id = any (v_omitted);
  for v_person in select value from jsonb_array_elements(p_victims) loop
    v_victim := jsonb_populate_record(null::public.work_accident_victims, v_person);
    if v_victim.id is null then
      insert into public.work_accident_victims (organization_id, client_id, case_id, employee_id,
        outside_name, outside_cnp, outside_employer_name, consequence, registering_employer_name, worker_facts_override)
      values (v_case.organization_id, v_case.client_id, v_case.id, v_victim.employee_id,
        v_victim.outside_name, v_victim.outside_cnp, v_victim.outside_employer_name, v_victim.consequence,
        v_victim.registering_employer_name, coalesce(v_victim.worker_facts_override, '{}'))
      returning id into v_person_id;
    else
      update public.work_accident_victims set employee_id = v_victim.employee_id, outside_name = v_victim.outside_name,
        outside_cnp = v_victim.outside_cnp, outside_employer_name = v_victim.outside_employer_name,
        consequence = v_victim.consequence, registering_employer_name = v_victim.registering_employer_name,
        worker_facts_override = coalesce(v_victim.worker_facts_override, worker_facts_override)
      where id = v_victim.id and case_id = v_case.id returning id into v_person_id;
      if not found then raise no_data_found; end if;
    end if;
    if v_person_id = any (v_kept) then raise invalid_parameter_value; end if;
    v_kept := array_append(v_kept, v_person_id);
    if v_person ? 'periods' then
      delete from public.work_accident_incapacity_periods where victim_id = v_person_id;
      insert into public.work_accident_incapacity_periods (organization_id, client_id, case_id, victim_id, started_on, ended_on, outcome)
      select v_case.organization_id, v_case.client_id, v_case.id, v_person_id, p.started_on, p.ended_on, p.outcome
      from jsonb_populate_recordset(null::public.work_accident_incapacity_periods, v_person -> 'periods') as p;
    end if;
  end loop;
  return v_case.id;
end;
$$;

create or replace function public.touch_open_work_accident()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_case public.work_accident_cases;
begin
  select * into v_case from public.work_accident_cases
    where id = coalesce(new.case_id, old.case_id) for no key update;
  if not found and tg_op = 'DELETE' then return old; end if;
  if tg_table_name = 'work_accident_evidence_files' and tg_op <> 'INSERT' and v_case.deleting_at is not null then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'work_accident_evidence_files' and tg_op <> 'INSERT' and v_case.ending <> 'none' then
    if old.ready_at is null and (tg_op = 'DELETE' or (new.ready_at is null and new.deleting_at is not null)) then
      return coalesce(new, old);
    end if;
  end if;
  if v_case.ending <> 'none' or v_case.deleting_at is not null then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  update public.work_accident_cases set updated_at = clock_timestamp() where id = v_case.id;
  return coalesce(new, old);
end;
$$;

create or replace function public.add_work_accident_sending(
  p_client_id uuid, p_case_id uuid, p_expected_updated_at timestamptz, p_sending jsonb, p_evidence_file_ids uuid[]
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_case public.work_accident_cases;
  v_sending public.work_accident_sendings;
  v_sending_id uuid;
begin
  select * into v_case from public.work_accident_cases
    where id = p_case_id and client_id = p_client_id
      and (organization_id = (select public.current_organization_id()) or (select auth.role()) = 'service_role')
    for update;
  if not found then raise no_data_found; end if;
  if v_case.updated_at is distinct from p_expected_updated_at then
    raise exception 'work_accident_changed' using errcode = 'WAC05';
  end if;
  v_sending := jsonb_populate_record(null::public.work_accident_sendings, p_sending);
  insert into public.work_accident_sendings (organization_id, client_id, case_id, step, victim_id, sent_on,
    recipient, channel, registration_number, answer, answer_note)
  values (v_case.organization_id, p_client_id, p_case_id, v_sending.step, v_sending.victim_id, v_sending.sent_on,
    v_sending.recipient, v_sending.channel, v_sending.registration_number, v_sending.answer, v_sending.answer_note)
  returning id into v_sending_id;
  if exists (
    select 1 from unnest(p_evidence_file_ids) as f(id)
    where not exists (select 1 from public.work_accident_evidence_files where id = f.id and case_id = p_case_id)
  ) then raise exception 'work_accident_evidence_unavailable' using errcode = 'WAC04'; end if;
  insert into public.work_accident_sending_files (organization_id, client_id, case_id, sending_id, evidence_file_id)
  select distinct v_case.organization_id, p_client_id, p_case_id, v_sending_id, f.id
  from unnest(p_evidence_file_ids) as f(id);
  return v_sending_id;
end;
$$;

create or replace function public.prepare_work_accident_delete(p_client_id uuid, p_case_id uuid)
returns setof public.work_accident_evidence_files language plpgsql set search_path = '' as $$
declare
  v_case public.work_accident_cases;
begin
  if (select auth.uid()) is not null and not (select public.is_organization_owner()) then
    raise insufficient_privilege;
  end if;
  select * into v_case from public.work_accident_cases
    where id = p_case_id and client_id = p_client_id for update;
  if not found then raise no_data_found; end if;
  if v_case.deleting_at is null then
    update public.work_accident_cases set deleting_at = now() where id = v_case.id;
  end if;
  update public.work_accident_evidence_files set deleting_at = now()
    where case_id = v_case.id and deleting_at is null;
  return query select * from public.work_accident_evidence_files where case_id = v_case.id;
end;
$$;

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
  select o.bucket_id::text, o.name::text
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
  order by 1, 2;
end;
$$;
