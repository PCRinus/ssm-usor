alter table public.work_accident_statements
  drop constraint work_accident_statements_check14,
  add column paper_object_id uuid,
  add column paper_sha256 text,
  add column paper_size_bytes integer,
  add column paper_mime_type text,
  add constraint statement_paper_original check (
    num_nonnulls(paper_original_path, paper_object_id, paper_sha256, paper_size_bytes, paper_mime_type) in (0, 5)
    and paper_original_path ~ ('^' || storage_prefix || '/paper-original-[0-9a-f]{32}$')
    and paper_sha256 ~ '^[0-9a-f]{64}$'
    and paper_size_bytes between 1 and 26214400
  ) not valid;

revoke insert on public.work_accident_statements from authenticated, service_role;
revoke update (paper_original_path, paper_received_at) on public.work_accident_statements from authenticated;
revoke update on public.work_accident_statements from service_role;
grant insert (id, organization_id, client_id, case_id, employee_id, outside_name, outside_employer_name,
  victim_id, role, state, requested_by, requested_at, signed_at, filed_at, filed_by, voided_at, voided_by,
  void_reason, parent_one_first_name, parent_two_first_name, id_document_type, id_document_series,
  id_document_number, id_document_issuer, id_document_issued_on, missing_worker_fields, statement_text,
  id_photo_path, signed_pdf_path, signature_evidence_path, typed_copy_path, id_photo_deleted_at,
  notified_at, notified_channel, correction_reported_at, correction_note, page_count, declared_details, form)
  on public.work_accident_statements to authenticated, service_role;
grant update (id, organization_id, client_id, case_id, employee_id, outside_name, outside_employer_name,
  victim_id, role, state, requested_by, requested_at, signed_at, filed_at, filed_by, voided_at, voided_by, void_reason,
  parent_one_first_name, parent_two_first_name, id_document_type, id_document_series, id_document_number,
  id_document_issuer, id_document_issued_on, missing_worker_fields, statement_text, id_photo_path,
  signed_pdf_path, signature_evidence_path, typed_copy_path, id_photo_deleted_at, notified_at,
  notified_channel, correction_reported_at, correction_note, page_count, declared_details, form)
  on public.work_accident_statements to service_role;

drop policy upload_work_accident_statement_objects on storage.objects;
drop function private.can_upload_work_accident_statement_object(text);

create policy published_paper_originals on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'work-accident-statements' or not starts_with(storage.filename(name), 'paper-original')
    or exists (
      select from public.work_accident_statements s
      where s.storage_prefix = regexp_replace(name, '/[^/]+$', '')
        and s.paper_original_path = name and s.paper_object_id = objects.id
    ));

-- A delayed upload must not repopulate a folder after a deletion has listed its objects.
create function private.guard_paper_upload()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform from public.work_accident_statements s
  join public.work_accident_cases a on a.id = s.case_id
  join public.clients c on c.id = s.client_id
  where s.storage_prefix = regexp_replace(new.name, '/[^/]+$', '')
    and storage.filename(new.name) ~ '^paper-original-[0-9a-f]{32}$'
    and a.deleting_at is null and c.archived_at is null
  for share of c, a, s;
  if not found or exists (
    select from private.file_backup_versions
    where bucket = new.bucket_id and path = new.name
  ) then
    raise exception 'paper_upload_unavailable' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_paper_upload from public, anon, authenticated, service_role;
create trigger guard_paper_upload before insert on storage.objects
  for each row when (new.bucket_id = 'work-accident-statements'
    and starts_with(storage.filename(new.name), 'paper-original'))
  execute function private.guard_paper_upload();

create function private.paper_original_type(mime text)
returns boolean language sql immutable set search_path = '' as $$
  select mime in ('application/pdf', 'image/jpeg', 'image/png', 'application/msword', 'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
$$;
revoke all on function private.paper_original_type from public, anon, authenticated, service_role;

alter table private.file_backup_versions
  drop constraint file_backup_statement_path,
  add constraint file_backup_statement_path check (
    bucket <> 'work-accident-statements' or (
      private.is_backup_uuid(split_part(path, '/', 2))
      and private.is_backup_uuid(split_part(path, '/', 4))
      and split_part(path, '/', 6) = source_id
      and path ~ ('^[^/]+/[^/]+/work-accidents/[^/]+/statements/[^/]+/' ||
        case when file_role = 'paper-original' then 'paper-original-[0-9a-f]{32}'
             else file_role || '-[0-9a-f]{8}\.pdf' end || '$')
    )
  ),
  add constraint file_backup_paper_original check (
    file_role <> 'paper-original' or (
      revision = 1 and size_bytes <= 26214400 and private.paper_original_type(content_type)
    )
  );

create function public.publish_statement_paper_original(
  p_organization_id uuid, p_client_id uuid, p_case_id uuid, p_statement_id uuid, p_member_id uuid,
  p_object_id uuid, p_path text, p_sha256 text, p_size_bytes integer, p_mime_type text
) returns table (committed boolean, backup_version_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  actor record;
  writable boolean;
  accident public.work_accident_cases;
  s public.work_accident_statements;
begin
  select * into actor from audit.current_actor();
  if actor.actor_id is null or coalesce(actor.impersonating_user_id, actor.actor_id) is distinct from p_member_id
    or not exists (
      select from public.organization_members
      where organization_id = p_organization_id and user_id = p_member_id for share
    ) then
    raise insufficient_privilege;
  end if;

  select stage = 'client' and archived_at is null into writable from public.clients
  where id = p_client_id and organization_id = p_organization_id for share;

  select * into accident from public.work_accident_cases
  where id = p_case_id and client_id = p_client_id and organization_id = p_organization_id for share;
  select * into s from public.work_accident_statements
  where id = p_statement_id and case_id = accident.id for update;

  if s.paper_original_path = p_path then
    if (s.paper_object_id, s.paper_sha256, s.paper_size_bytes, s.paper_mime_type)
      is distinct from (p_object_id, p_sha256, p_size_bytes, p_mime_type) then
      raise sqlstate 'PT500' using message = 'paper_original_mismatch';
    end if;
    if exists (select from private.file_backup_deployment) then
      select version_id into backup_version_id from private.file_backup_versions
      where organization_id = s.organization_id and file_role = 'paper-original' and source_id = s.id::text
        and revision = 1 and path = p_path and sha256 = p_sha256
        and size_bytes = p_size_bytes and content_type = p_mime_type;
      if not found then raise sqlstate 'PT500' using message = 'file_backup_version_mismatch'; end if;
    end if;
    committed := true;
    return next;
    return;
  end if;

  -- A late replay can arrive after deletion has retired the original but before verification.
  if exists (
    select from private.file_backup_versions
    where organization_id = p_organization_id and file_role = 'paper-original'
      and source_id = p_statement_id::text and (path = p_path or s.paper_original_path is null)
  ) then
    raise sqlstate 'PT500' using message = 'paper_original_mismatch';
  end if;
  if writable is not true then raise exception 'client_archived' using errcode = 'CLA01'; end if;
  if s.id is null or s.state <> 'on_paper' or s.paper_original_path is not null then
    raise exception 'statement_not_awaiting' using errcode = 'WAS03';
  end if;
  if accident.deleting_at is not null or accident.ending <> 'none' then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  perform from storage.objects
  where id = p_object_id and bucket_id = 'work-accident-statements' and name = p_path
    and metadata ->> 'mimetype' = p_mime_type and metadata ->> 'size' = p_size_bytes::text
    and private.paper_original_type(p_mime_type)
  for share;
  if not found then raise exception 'paper_original_unavailable' using errcode = '23514'; end if;

  update public.work_accident_statements
  set paper_original_path = p_path, paper_received_at = clock_timestamp(), paper_object_id = p_object_id,
    paper_sha256 = p_sha256, paper_size_bytes = p_size_bytes, paper_mime_type = p_mime_type
  where id = s.id;
  backup_version_id := private.register_file_backup(
    s.organization_id, 'paper-original', s.id::text, 1, p_path, p_sha256, p_size_bytes, p_mime_type
  );
  committed := true;
  return next;
end;
$$;

revoke all on function public.publish_statement_paper_original from public, anon, authenticated;
grant execute on function public.publish_statement_paper_original to service_role;
