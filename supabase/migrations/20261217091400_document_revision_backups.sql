alter table public.document_revisions
  drop constraint document_revisions_pdf_path_matches_docx,
  add column draft_save integer not null default 1 check (draft_save > 0),
  add column draft_sha256 text check (draft_sha256 ~ '^[0-9a-f]{64}$'),
  add column draft_size_bytes integer check (draft_size_bytes > 0),
  add column draft_object_id uuid,
  add column issued_pdf_size_bytes integer check (issued_pdf_size_bytes > 0),
  add column issued_pdf_object_id uuid;

create index file_backup_document_path_idx on private.file_backup_versions (path)
  where bucket = 'documents';

revoke insert, update, delete, truncate on public.document_revisions from authenticated, service_role;
revoke update (template_version_id, generation_id, data_snapshot, edited_at, edited_by, duty_fingerprints)
  on public.document_revisions from authenticated;
drop policy "members create draft revisions" on public.document_revisions;
drop policy "members update their draft revisions" on public.document_revisions;
drop policy "members delete their draft revisions" on public.document_revisions;
drop policy "members upload files of their draft revisions" on storage.objects;
drop policy "members replace files of their draft revisions" on storage.objects;
drop policy "members delete files of their draft revisions" on storage.objects;
drop function public.is_draft_document_path(text);
drop function public.issue_work_accident_dossier(uuid, text);
drop function public.issue_document_revision(uuid, text, text, text);

create or replace function public.is_readable_document_path(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.document_revisions r
    where (r.docx_path = p_path or r.pdf_path = p_path
      or regexp_replace(coalesce(r.docx_path, r.pdf_path), '\.(docx|pdf)$', '.signed.pdf') = p_path)
      and public.can_access_document(r.document_id)
  );
$$;

-- The issuance trigger recomputes the same dossier snapshot under the service role.
create or replace function public.work_accident_training_sheet_copies(p_case_id uuid)
returns table (employee_id uuid, sequence smallint, version integer, issued_at timestamptz, storage_path text)
language sql stable security definer set search_path = '' as $$
  with eligible as (
    select s.*, a.occurred_at
    from public.work_accident_cases a
    join public.work_accident_victims v on v.case_id = a.id
    join public.signed_sheets s on s.employee_id = v.employee_id and s.client_id = a.client_id
    where a.id = p_case_id and a.deleting_at is null
      and (a.organization_id = (select public.current_organization_id()) or current_setting('role') = 'service_role')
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

create or replace function public.work_accident_dossier_source_state(p_case_id uuid)
returns text language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(jsonb_build_array(
    a.occurred_at,
    coalesce(a.route_override, a.suggested_route),
    a.minor_dossier_requested,
    (select jsonb_agg(jsonb_build_array(r.id, d.title, r.docx_path, r.pdf_path, s.sha256) order by r.id)
     from public.client_documents d
     join public.document_revisions r on r.document_id = d.id and r.status = 'issued'
     left join public.document_signed_copies s on s.revision_id = r.id and s.confirmed_at is not null
     where d.work_accident_case_id = a.id and d.type_key in (
       'accident_investigation_report', 'accident_scene_note', 'accident_communication',
       'accident_commission_appointment', 'accident_scene_changes', 'work_accident_fiam', 'work_accident_fiam_annex'
     )),
    (select jsonb_agg(jsonb_build_array(s.id, s.victim_id, s.role, s.filed_at,
       s.signed_pdf_path, s.paper_original_path, s.typed_copy_path, s.signature_evidence_path,
       e.first_name, e.last_name) order by s.id)
     from public.work_accident_statements s
     left join public.employees e on e.id = s.employee_id
     where s.case_id = a.id and s.state = 'in_dossier' and s.role <> 'medical_declaration'),
    (select jsonb_agg(jsonb_build_array(f.id, f.replaces_id, f.dossier_section, f.sha256) order by f.id)
     from public.work_accident_evidence_files f
     where f.case_id = a.id and f.ready_at is not null and f.deleting_at is null),
    (select jsonb_agg(to_jsonb(t) || jsonb_build_object('first_name', e.first_name, 'last_name', e.last_name)
       order by t.employee_id, t.sequence)
     from public.work_accident_training_sheet_copies(a.id) t
     left join public.employees e on e.id = t.employee_id),
    (select jsonb_agg(jsonb_build_array(m.id, m.name, m.user_id, m.sort_order) order by m.id)
     from public.work_accident_commission_members m where m.case_id = a.id)
  )::text, 'UTF8')), 'hex')
  from public.work_accident_cases a
  where a.id = p_case_id and (a.organization_id = (select public.current_organization_id()) or current_setting('role') = 'service_role');
$$;

create or replace function private.protect_work_accident_document_revision()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_document public.client_documents;
  base text;
begin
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
  if v_document.work_accident_case_id is not null and
    (tg_op = 'INSERT' or (new.docx_path,new.pdf_path) is distinct from (old.docx_path,old.pdf_path)) then
    base := '^' || v_document.organization_id || '/' || v_document.client_id || '/'
      || v_document.id || '/' || new.revision || '-[0-9a-f]{32}\.';
    if new.docx_path !~ (base || 'docx$') or new.pdf_path !~ (base || 'pdf$') then
      raise exception 'invalid_accident_document_path' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

-- An upload already in flight must not repopulate a folder after deletion has listed it.
create function private.guard_document_upload()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  accident uuid;
begin
  select d.work_accident_case_id into accident
  from public.clients c join public.client_documents d on d.client_id = c.id
  where d.id = split_part(new.name, '/', 3)::uuid
    and d.client_id = split_part(new.name, '/', 2)::uuid
    and d.organization_id = split_part(new.name, '/', 1)::uuid and c.archived_at is null
  for share of c;
  if not found or not private.work_accident_accepts_document_writes(accident)
    or exists (select from private.file_backup_versions where bucket = 'documents' and path = new.name)
  then raise exception 'document_upload_unavailable' using errcode = '23514'; end if;
  return new;
end;
$$;

create trigger guard_document_upload before insert on storage.objects
  for each row when (new.bucket_id = 'documents'
    and new.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9]+-[0-9a-f]{32}\.(docx|pdf)$')
  execute function private.guard_document_upload();

create function private.keep_document_source()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select from private.file_backup_versions where bucket = 'documents' and path = old.name and verified_at is null
  ) then raise exception 'document_backup_pending' using errcode = '23514'; end if;
  return coalesce(new, old);
end;
$$;

create trigger keep_document_source before delete or update of name, bucket_id, version, metadata on storage.objects
  for each row when (old.bucket_id = 'documents'
    and old.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9]+-[0-9a-f]{32}\.(docx|pdf)$')
  execute function private.keep_document_source();

create function private.lock_revision_document(
  document uuid, member uuid, job uuid default null
) returns public.client_documents
language plpgsql set search_path = '' as $$
declare
  d public.client_documents;
  c public.clients;
  actor record;
begin
  select * into actor from audit.current_actor();
  select * into d from public.client_documents where id = document;
  if d.id is null or member is null or not exists (
    select from public.organization_members m where m.user_id = member
      and m.organization_id = d.organization_id and (not d.owners_only or m.role = 'owner') for share
  ) then raise sqlstate 'DOC01'; end if;
  if job is null then
    if coalesce(actor.impersonating_user_id, actor.actor_id) is distinct from member then
      raise insufficient_privilege;
    end if;
  elsif actor.actor_id is not null or d.document_group = 'other' or not exists (
    select from public.regeneration_job_items i join public.regeneration_jobs j on j.id = i.job_id
    where i.job_id = job and i.client_id = d.client_id and i.status = 'queued'
      and j.requested_by = member and j.type_key = d.type_key and j.organization_id = d.organization_id
    for share of i
  ) then raise insufficient_privilege; end if;

  select * into c from public.clients where id = d.client_id and organization_id = d.organization_id for share;
  if not found or c.archived_at is not null then raise sqlstate 'CLA01'; end if;
  if c.stage = 'lead' and not public.organization_has_offers(c.organization_id) then raise sqlstate 'CLL03'; end if;
  if d.work_accident_case_id is not null then
    perform from public.work_accident_cases where id = d.work_accident_case_id and client_id = c.id
      and deleting_at is null and ending = 'none' for no key update;
    if not found then raise sqlstate 'WAC01'; end if;
  end if;
  perform from public.client_documents where id = d.id and client_id = d.client_id
    and organization_id = d.organization_id and owners_only = d.owners_only and type_key = d.type_key
    and work_accident_case_id is not distinct from d.work_accident_case_id for update;
  if not found then raise sqlstate 'DOC01'; end if;
  return d;
end;
$$;

create function private.check_revision_file(
  d public.client_documents, n integer, word boolean, path text, object_id uuid, bytes integer, digest text
) returns text language plpgsql set search_path = '' as $$
declare
  mime text := case when word then 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                    else 'application/pdf' end;
begin
  perform from storage.objects o where o.bucket_id = 'documents' and o.name = path and o.id = object_id
    and o.metadata ->> 'mimetype' = mime and o.metadata ->> 'size' = bytes::text
    and bytes > 0 and digest ~ '^[0-9a-f]{64}$'
    and path ~ ('^' || d.organization_id || '/' || d.client_id || '/' || d.id || '/' || n
      || '-[0-9a-f]{32}\.' || case when word then 'docx' else 'pdf' end || '$')
  for share;
  if not found then raise exception 'invalid_document_file' using errcode = '23514'; end if;
  return mime;
end;
$$;

create function private.retire_document_draft(r public.document_revisions)
returns void language sql set search_path = '' as $$
  insert into private.file_backup_retirements (version_id, reason, retired_at)
  select v.version_id, 'replaced', clock_timestamp() from private.file_backup_versions v
  where v.organization_id = r.organization_id and v.source_id = r.id::text
    and v.file_role in ('draft-word', 'draft-pdf') and v.revision = r.draft_save
    and exists (select from private.file_backup_deployment)
  on conflict do nothing;
$$;

create function private.removable_document_path(org uuid, candidate text)
returns text language plpgsql set search_path = '' as $$
begin
  if not exists (
    select from private.file_backup_versions where bucket = 'documents' and path = candidate and verified_at is null
  ) then return candidate; end if;
  if exists (select from private.file_backup_deployment) then
    insert into private.deferred_file_removals (organization_id, bucket, path)
    values (org, 'documents', candidate) on conflict do nothing;
  end if;
  return null;
end;
$$;

create function public.publish_document_draft(
  p_member_id uuid, p_draft jsonb, p_expected_path text default null, p_job_id uuid default null
) returns table (revision_id uuid, backup_version_id uuid, remove_path text)
language plpgsql security definer set search_path = '' as $$
declare
  candidate public.document_revisions := jsonb_populate_record(null::public.document_revisions, p_draft);
  d public.client_documents := private.lock_revision_document(candidate.document_id, p_member_id, p_job_id);
  previous public.document_revisions;
  actor uuid;
  word boolean := d.type_key <> 'accident_dossier';
  candidate_path text := coalesce(candidate.docx_path, candidate.pdf_path);
  mime text;
begin
  select coalesce(actor_id, p_member_id) into actor from audit.current_actor();
  select * into previous from public.document_revisions where document_id = d.id and status = 'draft' for update;
  if (previous.id, coalesce(previous.docx_path, previous.pdf_path))
      is distinct from (candidate.id, p_expected_path)
    or (previous.id is not null and candidate.revision is distinct from previous.revision)
    or (previous.id is null and candidate.revision is distinct from (
      select coalesce(max(revision), 0) + 1 from public.document_revisions where document_id = d.id
    ))
    or (p_job_id is not null and not exists (
      select from public.documents_behind where document_id = d.id and not edited_draft
    ))
  then raise sqlstate 'DOC02'; end if;

  if num_nonnulls(candidate.docx_path, candidate.pdf_path) <> 1
    or word <> (candidate.docx_path is not null) or candidate_path = p_expected_path
    or exists (select from private.file_backup_versions v where v.bucket = 'documents' and v.path = candidate_path)
  then raise sqlstate '23514'; end if;
  mime := private.check_revision_file(d, candidate.revision, word, candidate_path, candidate.draft_object_id,
    candidate.draft_size_bytes, candidate.draft_sha256);
  if previous.id is null then
    insert into public.document_revisions (
      organization_id, document_id, revision, created_by, template_version_id, generation_id,
      data_snapshot, duty_fingerprints, edited_at, edited_by, docx_path, pdf_path,
      draft_object_id, draft_size_bytes, draft_sha256
    ) values (
      d.organization_id, d.id, candidate.revision, actor, candidate.template_version_id, candidate.generation_id,
      candidate.data_snapshot, candidate.duty_fingerprints, candidate.edited_at, candidate.edited_by,
      candidate.docx_path, candidate.pdf_path, candidate.draft_object_id, candidate.draft_size_bytes,
      candidate.draft_sha256
    ) returning id, draft_save into revision_id, candidate.draft_save;
  else
    if candidate.edited_at is not null then
      candidate.template_version_id := previous.template_version_id;
      candidate.generation_id := previous.generation_id;
      candidate.data_snapshot := previous.data_snapshot;
      candidate.duty_fingerprints := previous.duty_fingerprints;
      candidate.edited_by := actor;
    end if;
    update public.document_revisions set
      template_version_id = candidate.template_version_id, generation_id = candidate.generation_id,
      data_snapshot = candidate.data_snapshot, duty_fingerprints = candidate.duty_fingerprints,
      edited_at = candidate.edited_at, edited_by = candidate.edited_by,
      docx_path = candidate.docx_path, pdf_path = candidate.pdf_path,
      draft_object_id = candidate.draft_object_id, draft_size_bytes = candidate.draft_size_bytes,
      draft_sha256 = candidate.draft_sha256, draft_save = draft_save + 1
    where id = previous.id returning id, draft_save into revision_id, candidate.draft_save;
    perform private.retire_document_draft(previous);
    remove_path := private.removable_document_path(d.organization_id, p_expected_path);
  end if;
  backup_version_id := private.register_file_backup(d.organization_id,
    case when word then 'draft-word' else 'draft-pdf' end, revision_id::text, candidate.draft_save,
    candidate_path, candidate.draft_sha256, candidate.draft_size_bytes, mime);
  return next;
end;
$$;

create function public.issue_document_revision(
  p_member_id uuid, p_revision_id uuid, p_expected_path text, p_sha256 text, p_size_bytes integer,
  p_pdf jsonb default null
) returns table (word_backup_version_id uuid, pdf_backup_version_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  d public.client_documents;
  r public.document_revisions;
  mime text;
  issued_path text := p_pdf ->> 'path';
  pdf_digest text := p_pdf ->> 'sha256';
  pdf_size integer := (p_pdf ->> 'size')::integer;
  pdf_object uuid := (p_pdf ->> 'id')::uuid;
begin
  d := private.lock_revision_document(
    (select document_id from public.document_revisions where id = p_revision_id), p_member_id);
  select * into r from public.document_revisions where id = p_revision_id and document_id = d.id for update;
  if not found then raise sqlstate 'DOC01'; end if;
  if r.status <> 'draft' or coalesce(r.docx_path, r.pdf_path) is distinct from p_expected_path
    then raise sqlstate 'DOC02'; end if;
  if (r.draft_sha256, r.draft_size_bytes) is distinct from (p_sha256, p_size_bytes) then
    raise exception 'draft_content_mismatch' using errcode = '23514';
  end if;
  mime := private.check_revision_file(d, r.revision, r.docx_path is not null, p_expected_path,
    r.draft_object_id, p_size_bytes, p_sha256);
  if r.docx_path is null then
    if p_pdf is not null then raise sqlstate '23514'; end if;
    issued_path := r.pdf_path;
    pdf_digest := p_sha256;
    pdf_size := p_size_bytes;
    pdf_object := r.draft_object_id;
  elsif p_pdf is not null then
    if exists (select from private.file_backup_versions where bucket = 'documents' and path = issued_path)
      then raise sqlstate '23514'; end if;
    perform private.check_revision_file(d, r.revision, false, issued_path, pdf_object, pdf_size, pdf_digest);
  end if;

  update public.document_revisions set status = 'superseded', superseded_at = now()
    where document_id = d.id and status = 'issued';
  update public.document_revisions set status = 'issued', issued_at = now(),
    issued_by = (select actor_id from audit.current_actor()),
    docx_sha256 = case when r.docx_path is not null then p_sha256 end,
    pdf_path = issued_path, pdf_sha256 = pdf_digest,
    issued_pdf_size_bytes = pdf_size, issued_pdf_object_id = pdf_object
  where id = r.id;
  perform private.retire_document_draft(r);
  if r.docx_path is not null then
    word_backup_version_id := private.register_file_backup(d.organization_id, 'issued-word',
      r.id::text, 1, r.docx_path, p_sha256, p_size_bytes, mime);
  end if;
  if issued_path is not null then
    pdf_backup_version_id := private.register_file_backup(d.organization_id, 'issued-pdf',
      r.id::text, 1, issued_path, pdf_digest, pdf_size, 'application/pdf');
  end if;
  return next;
end;
$$;

create function public.delete_document_draft(p_member_id uuid, p_revision_id uuid, p_expected_path text)
returns table (remove_path text)
language plpgsql security definer set search_path = '' as $$
declare
  d public.client_documents;
begin
  d := private.lock_revision_document(
    (select document_id from public.document_revisions where id = p_revision_id), p_member_id);
  delete from public.document_revisions where id = p_revision_id and document_id = d.id and status = 'draft'
    and coalesce(docx_path, pdf_path) = p_expected_path;
  if not found then raise sqlstate 'DOC02'; end if;
  remove_path := private.removable_document_path(d.organization_id, p_expected_path);
  return next;
end;
$$;

revoke all on function private.guard_document_upload, private.keep_document_source, private.lock_revision_document,
  private.check_revision_file, private.retire_document_draft, private.removable_document_path,
  public.publish_document_draft, public.issue_document_revision, public.delete_document_draft
  from public, anon, authenticated, service_role;
grant execute on function public.publish_document_draft, public.issue_document_revision,
  public.delete_document_draft to service_role;
