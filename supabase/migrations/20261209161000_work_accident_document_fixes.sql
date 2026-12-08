alter table public.work_accident_evidence_files add column dossier_section text
  check (dossier_section in ('c', 'd', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r'));
grant insert (dossier_section), update (dossier_section) on public.work_accident_evidence_files to authenticated;

create function public.save_work_accident_dossier_sections(
  p_case_id uuid, p_expected_updated_at timestamptz, p_sections jsonb
)
returns void language plpgsql set search_path = '' as $$
declare
  v_case public.work_accident_cases;
begin
  select * into v_case from public.work_accident_cases
  where id = p_case_id for no key update;
  if not found then raise no_data_found; end if;
  if v_case.ending <> 'none' or v_case.deleting_at is not null then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  if v_case.updated_at is distinct from p_expected_updated_at then
    raise exception 'work_accident_changed' using errcode = 'WAC05';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_sections) as s(id uuid, section text)
    where not exists (
      select 1 from public.work_accident_evidence_files f
      where f.id = s.id and f.case_id = p_case_id and f.ready_at is not null and f.deleting_at is null
    )
  ) then raise exception 'work_accident_evidence_unavailable' using errcode = 'WAC04'; end if;
  update public.work_accident_evidence_files f set dossier_section = s.section
  from jsonb_to_recordset(p_sections) as s(id uuid, section text)
  where f.id = s.id and f.case_id = p_case_id and f.dossier_section is distinct from s.section;
end;
$$;
revoke all on function public.save_work_accident_dossier_sections(uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.save_work_accident_dossier_sections(uuid, timestamptz, jsonb) to authenticated;

revoke insert on public.work_accident_sending_documents from authenticated;
drop policy members_insert on public.work_accident_sending_documents;

create or replace function private.check_work_accident_sending_revision()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from public.document_revisions r
    join public.client_documents d on d.id = r.document_id
    where r.id = new.revision_id and r.status in ('issued', 'superseded')
      and d.work_accident_case_id = new.case_id
      and d.client_id = new.client_id and d.organization_id = new.organization_id
  ) then
    raise exception 'work_accident_revision_unavailable' using errcode = 'WAC08';
  end if;
  return new;
end;
$$;

create or replace function public.add_work_accident_sending(
  p_client_id uuid, p_case_id uuid, p_expected_updated_at timestamptz, p_sending jsonb,
  p_evidence_file_ids uuid[], p_document_revision_ids uuid[]
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_sending_id uuid;
begin
  if not exists (
    select 1 from public.work_accident_cases
    where id = p_case_id and client_id = p_client_id
      and (organization_id = (select public.current_organization_id()) or (select auth.role()) = 'service_role')
  ) then raise no_data_found; end if;
  v_sending_id := public.add_work_accident_sending(
    p_client_id, p_case_id, p_expected_updated_at, p_sending, p_evidence_file_ids
  );
  insert into public.work_accident_sending_documents (organization_id, client_id, case_id, sending_id, revision_id)
  select distinct s.organization_id, s.client_id, s.case_id, s.id, r.id
  from public.work_accident_sendings s
  cross join unnest(p_document_revision_ids) as r(id)
  where s.id = v_sending_id;
  return v_sending_id;
end;
$$;

create function public.work_accident_dossier_source_state(p_case_id uuid)
returns text language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(jsonb_build_array(
    a.occurred_at,
    (select jsonb_agg(jsonb_build_array(r.id, d.title, r.docx_path, r.pdf_path, s.sha256) order by r.id)
     from public.client_documents d
     join public.document_revisions r on r.document_id = d.id and r.status = 'issued'
     left join public.document_signed_copies s on s.revision_id = r.id and s.confirmed_at is not null
     where d.work_accident_case_id = a.id and d.type_key in (
       'accident_investigation_report', 'accident_scene_note', 'accident_communication',
       'accident_commission_appointment', 'accident_scene_changes', 'work_accident_fiam', 'work_accident_fiam_annex'
     )),
    (select jsonb_agg(jsonb_build_array(s.id, s.victim_id, s.role, s.filed_at,
       s.signed_pdf_path, s.paper_original_path, s.typed_copy_path, s.signature_evidence_path) order by s.id)
     from public.work_accident_statements s
     where s.case_id = a.id and s.state = 'in_dossier' and s.role <> 'medical_declaration'),
    (select jsonb_agg(jsonb_build_array(f.id, f.replaces_id, f.dossier_section, f.sha256) order by f.id)
     from public.work_accident_evidence_files f
     where f.case_id = a.id and f.ready_at is not null and f.deleting_at is null),
    (select jsonb_agg(to_jsonb(t) order by t.employee_id, t.sequence)
     from public.work_accident_training_sheet_copies(a.id) t),
    (select jsonb_agg(jsonb_build_array(m.id, m.name, m.user_id, m.sort_order) order by m.id)
     from public.work_accident_commission_members m where m.case_id = a.id)
  )::text, 'UTF8')), 'hex')
  from public.work_accident_cases a
  where a.id = p_case_id and a.organization_id = (select public.current_organization_id());
$$;
revoke all on function public.work_accident_dossier_source_state(uuid) from public, anon;
grant execute on function public.work_accident_dossier_source_state(uuid) to authenticated;

create or replace function private.protect_work_accident_document_revision()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_document public.client_documents;
  v_file_base text;
begin
  -- Case deletion removes the revision history after it has emptied the case's storage.
  if tg_op = 'DELETE' and (pg_trigger_depth() > 1 or (select auth.uid()) is null) then
    return old;
  end if;

  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 and (select auth.uid()) is null
    and to_jsonb(new) - array['created_by', 'edited_by', 'issued_by']
      = to_jsonb(old) - array['created_by', 'edited_by', 'issued_by']
    and (new.created_by is null or new.created_by is not distinct from old.created_by)
    and (new.edited_by is null or new.edited_by is not distinct from old.edited_by)
    and (new.issued_by is null or new.issued_by is not distinct from old.issued_by)
  then
    return new;
  end if;

  select * into v_document from public.client_documents
  where id = coalesce(old.document_id, new.document_id);
  if not private.work_accident_accepts_document_writes(v_document.work_accident_case_id) then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;

  if tg_op = 'UPDATE' and v_document.type_key = 'accident_dossier'
    and old.status = 'draft' and new.status = 'issued'
  then
    -- Evidence and statements already write through the case; source revisions take a share lock.
    perform 1 from public.work_accident_cases where id = v_document.work_accident_case_id for no key update;
    if old.data_snapshot ->> 'sourceState' is null
      or old.data_snapshot ->> 'sourceState' is distinct from
        public.work_accident_dossier_source_state(v_document.work_accident_case_id)
    then
      raise exception 'work_accident_dossier_stale' using errcode = 'WAC07';
    end if;
  end if;

  if (new.docx_path is null) <> (v_document.type_key = 'accident_dossier') then
    raise exception 'Only a numbered dossier has a PDF as its source file.' using errcode = '23514';
  end if;
  if v_document.work_accident_case_id is not null then
    v_file_base := v_document.organization_id::text || '/' || v_document.client_id::text
      || '/' || v_document.id::text || '/' || new.revision::text;
    if v_document.type_key = 'accident_dossier' and new.pdf_path is distinct from v_file_base || '.pdf'
      or v_document.type_key <> 'accident_dossier' and (
        new.docx_path is distinct from v_file_base || '.docx'
        or (new.pdf_path is not null and new.pdf_path is distinct from v_file_base || '.pdf')
      )
    then
      raise exception 'The file does not belong to this accident document revision.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.protect_work_accident_signed_copy()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and (pg_trigger_depth() > 1 or (select auth.uid()) is null) then
    return old;
  end if;
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 and (select auth.uid()) is null
    and to_jsonb(new) - array['uploaded_by', 'confirmed_by']
      = to_jsonb(old) - array['uploaded_by', 'confirmed_by']
    and (new.uploaded_by is null or new.uploaded_by is not distinct from old.uploaded_by)
    and (new.confirmed_by is null or new.confirmed_by is not distinct from old.confirmed_by)
  then
    return new;
  end if;
  if not private.work_accident_accepts_document_writes((
    select d.work_accident_case_id from public.client_documents d
    where d.id = coalesce(old.document_id, new.document_id)
  )) then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  return coalesce(new, old);
end;
$$;

drop function public.work_accident_dossier_signature_details(uuid);

drop trigger audit_insert on public.signed_sheets;
drop trigger audit_update on public.signed_sheets;
drop trigger audit_delete on public.signed_sheets;
create trigger audit_insert after insert on public.signed_sheets
  referencing new table as new_rows for each statement execute function audit.record_changes('id', 'domain', 'sequence', 'version', 'storage_path');
create trigger audit_update after update on public.signed_sheets
  referencing old table as old_rows new table as new_rows for each statement execute function audit.record_changes('id', 'domain', 'sequence', 'version', 'storage_path');
create trigger audit_delete after delete on public.signed_sheets
  referencing old table as old_rows for each statement execute function audit.record_changes('id', 'domain', 'sequence', 'version', 'storage_path');

create or replace function public.work_accident_training_sheet_copies(p_case_id uuid)
returns table (employee_id uuid, sequence smallint, version integer, issued_at timestamptz, storage_path text)
language sql stable security definer set search_path = '' as $$
  with eligible as (
    select s.*, a.occurred_at
    from public.work_accident_cases a
    join public.work_accident_victims v on v.case_id = a.id
    join public.signed_sheets s on s.employee_id = v.employee_id and s.client_id = a.client_id
    where a.id = p_case_id and a.deleting_at is null
      and a.organization_id = (select public.current_organization_id())
      and s.domain = 'ssm' and s.certified_at <= a.occurred_at
  )
  select distinct s.employee_id, s.sequence, coalesce(h.version, 1),
    coalesce(h.issued_at, s.certified_at), o.name
  from eligible s
  left join lateral (
    select (e.details -> 'version' ->> 1)::integer as version, e.occurred_at as issued_at,
      e.details -> 'storage_path' ->> 1 as storage_path
    from audit.events e
    where e.table_name = 'signed_sheets' and e.row_id = s.id
      and e.organization_id = s.organization_id and e.occurred_at <= s.occurred_at
      and e.details -> 'version' ->> 1 is not null
    order by e.occurred_at desc, e.id desc
    limit 1
  ) h on true
  cross join lateral (
    select f.name
    from storage.objects f
    where f.bucket_id = 'documents'
      and (
        f.name = coalesce(h.storage_path, case when coalesce(h.version, 1) = s.version then s.storage_path end)
        or (h.storage_path is null and h.version < s.version and f.created_at <= h.issued_at and (
          f.name like s.organization_id::text || '/signed-sheets/' || s.client_id::text || '/'
            || s.employee_id::text || '/ssm-' || s.sequence::text || '/v' || h.version::text || '-%.pdf'
          or f.name like 'signed-sheets/' || s.client_id::text || '/'
            || s.employee_id::text || '/ssm-' || s.sequence::text || '/v' || h.version::text || '-%.pdf'
        ))
      )
      and f.created_at <= s.occurred_at
    order by f.created_at desc, f.name
    limit 1
  ) o
  order by s.employee_id, s.sequence;
$$;
