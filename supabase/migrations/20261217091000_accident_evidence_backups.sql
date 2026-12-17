revoke update (ready_at), delete on public.work_accident_evidence_files from authenticated;
-- Only prepare_work_accident_delete needs a visible intermediate state across requests.
create policy prepare_case_evidence_deletion on public.work_accident_evidence_files
  as restrictive for update to authenticated using (true)
  with check (deleting_at is null or exists (
    select from public.work_accident_cases a where a.id = case_id and a.deleting_at is not null
  ));

drop policy members_upload_pending_case_evidence on storage.objects;
drop policy members_remove_deleting_case_evidence on storage.objects;
alter policy members_read_case_evidence on storage.objects
  using (bucket_id = 'client-files' and exists (
    select from public.work_accident_evidence_files f
    where f.storage_path = name and f.ready_at is not null and f.deleting_at is null
  ));

-- Check after the unique index wait so that a concurrent deletion's retirement is visible.
create function private.check_accident_evidence_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select from private.file_backup_versions
    where organization_id = new.organization_id and file_role = 'accident-evidence'
      and source_id = new.id::text
  ) or exists (
    select from storage.objects where bucket_id = 'client-files' and name = new.storage_path
  ) then
    raise exception 'accident_evidence_id_in_use' using errcode = '23505';
  end if;
  return null;
end;
$$;

create trigger check_accident_evidence_identity after insert on public.work_accident_evidence_files
  for each row execute function private.check_accident_evidence_identity();

create function public.publish_work_accident_evidence(
  p_organization_id uuid, p_client_id uuid, p_case_id uuid, p_file_id uuid, p_member_id uuid,
  p_object_id uuid, p_path text, p_sha256 text, p_size_bytes integer, p_mime_type text,
  p_replaces_id uuid default null
) returns table (evidence public.work_accident_evidence_files, backup_version_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  actor record;
  accident public.work_accident_cases;
begin
  select * into actor from audit.current_actor();
  if actor.actor_id is null or coalesce(actor.impersonating_user_id, actor.actor_id) is distinct from p_member_id
    or not exists (
      select from public.organization_members
      where organization_id = p_organization_id and user_id = p_member_id for share
    ) then
    raise insufficient_privilege;
  end if;

  perform from public.clients
  where id = p_client_id and organization_id = p_organization_id and stage = 'client' and archived_at is null
  for share;
  if not found then raise exception 'client_archived' using errcode = 'CLA01'; end if;

  select * into accident from public.work_accident_cases
  where id = p_case_id and client_id = p_client_id and organization_id = p_organization_id
  for no key update;
  if not found then raise no_data_found; end if;
  if accident.ending <> 'none' or accident.deleting_at is not null then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;

  select * into evidence from public.work_accident_evidence_files
  where id = p_file_id and case_id = p_case_id and client_id = p_client_id and organization_id = p_organization_id
    and uploaded_by = actor.actor_id and deleting_at is null
    and storage_path = p_path and sha256 = p_sha256 and size_bytes = p_size_bytes and mime_type = p_mime_type
  for update;
  if not found or (evidence.ready_at is null and evidence.replaces_id is distinct from p_replaces_id)
    or not exists (
      select from storage.objects o
      where o.id = p_object_id and o.bucket_id = 'client-files' and o.name = evidence.storage_path
        and o.metadata ->> 'mimetype' = evidence.mime_type and o.metadata ->> 'size' = evidence.size_bytes::text
    ) then
    raise exception 'work_accident_evidence_unavailable' using errcode = 'WAC04';
  end if;

  if evidence.ready_at is null then
    update public.work_accident_evidence_files set ready_at = clock_timestamp()
    where id = p_file_id returning * into evidence;
    backup_version_id := private.register_file_backup(
      evidence.organization_id, 'accident-evidence', evidence.id::text, 1, evidence.storage_path,
      evidence.sha256, evidence.size_bytes, evidence.mime_type
    );
  elsif exists (select from private.file_backup_deployment) then
    select version_id into backup_version_id from private.file_backup_versions
    where organization_id = p_organization_id and file_role = 'accident-evidence' and source_id = p_file_id::text
      and revision = 1 and path = p_path and sha256 = p_sha256
      and size_bytes = p_size_bytes and content_type = p_mime_type;
    if not found then raise exception 'accident_evidence_backup_mismatch'; end if;
  end if;
  return next;
end;
$$;

create or replace function public.protect_work_accident_evidence()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and coalesce(new.organization_id, old.organization_id) is distinct from public.current_organization_id() then
    raise insufficient_privilege;
  end if;
  if tg_op = 'INSERT' then
    if new.replaces_id is not null and not exists (
      select 1 from public.work_accident_evidence_files
      where id = new.replaces_id and case_id = new.case_id and ready_at is not null and deleting_at is null
    ) then
      raise exception 'work_accident_evidence_unavailable' using errcode = 'WAC04';
    end if;
    return new;
  end if;
  if old.locked_at is not null and (tg_op = 'DELETE' or new.deleting_at is not null) then
    raise exception 'work_accident_evidence_locked' using errcode = 'WAC03';
  end if;
  if tg_op = 'DELETE' and old.deleting_at is null then
    raise exception 'work_accident_evidence_unavailable' using errcode = 'WAC04';
  end if;
  if tg_op = 'UPDATE' and new.ready_at is distinct from old.ready_at and (
    old.ready_at is not null or new.ready_at is null or old.deleting_at is not null or not exists (
      select 1 from storage.objects where bucket_id = 'client-files' and name = old.storage_path
    )
  ) then
    raise exception 'work_accident_evidence_unavailable' using errcode = 'WAC04';
  end if;
  if tg_op = 'UPDATE' and old.deleting_at is not null and new.deleting_at is distinct from old.deleting_at then
    raise exception 'work_accident_evidence_unavailable' using errcode = 'WAC04';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger retire_deleted_accident_evidence after delete on public.work_accident_evidence_files
  for each row execute function private.retire_deleted_files('accident-evidence');
create trigger defer_deleted_accident_evidence after delete on public.work_accident_evidence_files
  for each row execute function private.defer_deleted_client_file();

create function public.delete_work_accident_evidence(
  p_client_id uuid, p_case_id uuid, p_file_id uuid default null, p_pending_only boolean default false
) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := public.current_organization_id();
  accident public.work_accident_cases;
  paths text[];
begin
  perform from public.clients where id = p_client_id and organization_id = org for share;
  if not found then raise no_data_found; end if;
  select * into accident from public.work_accident_cases
  where id = p_case_id and client_id = p_client_id and organization_id = org for no key update;
  if not found then raise no_data_found; end if;

  if p_file_id is null then
    if p_pending_only or accident.deleting_at is null or not public.is_organization_owner() then
      raise insufficient_privilege;
    end if;
  else
    update public.work_accident_evidence_files set deleting_at = clock_timestamp()
    where organization_id = org and client_id = p_client_id and case_id = p_case_id
      and id = p_file_id and deleting_at is null
      and (not p_pending_only or (ready_at is null and uploaded_by = auth.uid()));
  end if;

  -- Return one array so the REST row limit cannot truncate a large case's removal list.
  with deleted as (
    delete from public.work_accident_evidence_files
    where organization_id = org and client_id = p_client_id and case_id = p_case_id
      and (p_file_id is null or id = p_file_id)
      and (not p_pending_only or (ready_at is null and uploaded_by = auth.uid()))
    returning storage_path
  )
  select array(select storage_path from deleted) into paths;

  -- A backup can finish while the delete waits. Check holds in a fresh snapshot after the deferral triggers.
  return array(
    select candidate from unnest(paths) as candidate
    where not exists (
      select from private.file_backup_versions
      where bucket = 'client-files' and path = candidate and verified_at is null
    )
  );
end;
$$;

revoke all on function private.check_accident_evidence_identity, public.publish_work_accident_evidence,
  public.delete_work_accident_evidence from public, anon, authenticated, service_role;
grant execute on function public.publish_work_accident_evidence to service_role;
grant execute on function public.delete_work_accident_evidence to authenticated;
