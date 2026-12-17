alter table public.client_files add column ready_at timestamptz;

-- Confirmation still owns the visibility of import folders until each copy is published.
create policy client_file_publication on public.client_files as restrictive for all to authenticated
  using (ready_at is not null or import_id is not null)
  with check (true);

drop policy "members upload the client files of their rows" on storage.objects;
drop policy "members remove the client files they may change" on storage.objects;

create or replace function public.is_readable_client_file_path(p_path text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (select from public.client_files where storage_path = p_path);
$$;

create or replace function public.is_writable_client_file_path(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.client_files f join public.clients c on c.id = f.client_id
    where f.storage_path = p_path and (f.ready_at is not null or f.import_id is not null)
      and f.organization_id = public.current_organization_id()
      and (not f.owners_only or public.is_organization_owner())
      and (f.uploaded_by = auth.uid() or public.is_organization_owner())
      and c.archived_at is null
      and (c.stage <> 'lead' or public.organization_has_offers(c.organization_id))
  );
$$;

-- An insert waiting on a concurrent delete must see its newly committed ledger entry.
create function private.check_client_file_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select from private.file_backup_versions
    where organization_id = new.organization_id and file_role = 'client-file'
      and source_id = new.id::text
  ) or exists (
    select from storage.objects where bucket_id = 'client-files' and name = new.storage_path
  ) then
    raise exception 'client_file_id_in_use' using errcode = '23505';
  end if;
  return null;
end;
$$;

create trigger check_client_file_identity after insert on public.client_files
  for each row execute function private.check_client_file_identity();

create function public.publish_client_file(
  p_organization_id uuid, p_client_id uuid, p_file_id uuid, p_member_id uuid,
  p_object_id uuid, p_path text, p_sha256 text, p_size_bytes integer, p_mime_type text
) returns table (backup_version_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  actor record;
  client public.clients%rowtype;
  file public.client_files%rowtype;
begin
  select * into actor from audit.current_actor();
  if actor.actor_id is null or coalesce(actor.impersonating_user_id, actor.actor_id) is distinct from p_member_id then
    raise exception 'client_file_actor_changed' using errcode = '42501';
  end if;

  select * into client from public.clients
  where id = p_client_id and organization_id = p_organization_id for share;
  if not found or client.archived_at is not null then
    raise exception 'client_archived' using errcode = 'CLA01';
  end if;
  if client.stage = 'lead' and not public.organization_has_offers(p_organization_id) then
    raise exception 'offers_not_in_plan' using errcode = 'CLL03';
  end if;

  select * into file from public.client_files
  where id = p_file_id and client_id = p_client_id and organization_id = p_organization_id
    and import_id is null and uploaded_by = actor.actor_id
    and storage_path = p_path and sha256 = p_sha256 and size_bytes = p_size_bytes and mime_type = p_mime_type
  for update;
  if not found or not exists (
    select from public.organization_members m
    where m.user_id = p_member_id and m.organization_id = p_organization_id
      and (m.role = 'owner' or (not file.owners_only and client.stage = 'client'))
    for share
  ) then
    raise exception 'client_file_unavailable' using errcode = '42501';
  end if;
  if file.employee_id is not null and not exists (
    select from public.employees e
    where e.id = file.employee_id and e.client_id = p_client_id and e.archived_at is null
    for share
  ) then
    raise exception 'employee_unavailable' using errcode = '42501';
  end if;
  if not exists (
    select from storage.objects o
    where o.id = p_object_id and o.bucket_id = 'client-files' and o.name = file.storage_path
      and o.metadata ->> 'mimetype' = file.mime_type and o.metadata ->> 'size' = file.size_bytes::text
  ) then
    raise exception 'client_file_object_mismatch' using errcode = '23514';
  end if;

  if file.ready_at is null then
    update public.client_files set ready_at = clock_timestamp() where id = file.id;
    backup_version_id := private.register_file_backup(
      file.organization_id, 'client-file', file.id::text, 1, file.storage_path,
      file.sha256, file.size_bytes, file.mime_type
    );
  elsif exists (select from private.file_backup_deployment) then
    select version_id into backup_version_id from private.file_backup_versions
    where organization_id = file.organization_id and file_role = 'client-file' and source_id = file.id::text
      and revision = 1 and path = file.storage_path and sha256 = file.sha256
      and size_bytes = file.size_bytes and content_type = file.mime_type;
    if not found then raise exception 'client_file_backup_mismatch'; end if;
  end if;
  return next;
end;
$$;

create trigger retire_deleted_client_file after delete on public.client_files
  for each row execute function private.retire_deleted_files('client-file');

-- A member can also delete the row directly through PostgREST.
create function private.defer_deleted_client_file()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select from private.file_backup_deployment) and exists (
    select from private.file_backup_versions
    where bucket = 'client-files' and path = old.storage_path and verified_at is null
  ) then
    insert into private.deferred_file_removals (organization_id, bucket, path)
    values (old.organization_id, 'client-files', old.storage_path)
    on conflict do nothing;
  end if;
  return null;
end;
$$;

create trigger defer_deleted_client_file after delete on public.client_files
  for each row execute function private.defer_deleted_client_file();

create function public.delete_client_file(p_client_id uuid, p_file_id uuid)
returns table (remove_path text)
language plpgsql security definer set search_path = '' as $$
declare
  candidate text;
begin
  perform from public.clients
  where id = p_client_id and organization_id = public.current_organization_id() and archived_at is null
  for share;
  if not found then return; end if;
  select storage_path into candidate from public.client_files
  where id = p_file_id and client_id = p_client_id and organization_id = public.current_organization_id()
  for update;
  if not found or not public.is_writable_client_file_path(candidate) then return; end if;

  delete from public.client_files where id = p_file_id;
  if not exists (
    select from private.file_backup_versions
    where bucket = 'client-files' and path = candidate and verified_at is null
  ) then
    remove_path := candidate;
  end if;
  return next;
end;
$$;

revoke all on function private.check_client_file_identity, private.defer_deleted_client_file,
  public.publish_client_file, public.delete_client_file from public, anon, authenticated, service_role;
grant execute on function public.publish_client_file to service_role;
grant execute on function public.delete_client_file to authenticated;
