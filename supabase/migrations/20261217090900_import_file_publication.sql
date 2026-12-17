alter policy client_file_publication on public.client_files using (ready_at is not null);

create or replace function public.delete_client_file(p_client_id uuid, p_file_id uuid)
returns table (remove_path text)
language plpgsql security definer set search_path = '' as $$
declare
  candidate text;
begin
  perform from public.clients
  where id = p_client_id and organization_id = public.current_organization_id()
  for share;
  if not found then return; end if;
  delete from public.client_files
  where id = p_file_id and client_id = p_client_id and organization_id = public.current_organization_id()
    and ready_at is not null
    and (not owners_only or public.is_organization_owner())
    and (uploaded_by = auth.uid() or public.is_organization_owner())
  returning storage_path into candidate;
  if not found then return; end if;
  if not exists (
    select from private.file_backup_versions
    where bucket = 'client-files' and path = candidate and verified_at is null
  ) then
    remove_path := candidate;
  end if;
  return next;
end;
$$;

-- Page from the remaining destinations. An offset would skip files as concurrent workers finish.
create function public.pending_import_copies(p_import_id uuid)
returns table(client_file_id uuid, source_path text, target_path text)
language sql stable set search_path = '' as $$
  select c.client_file_id, c.source_path, c.target_path
  from public.import_folder_copies(p_import_id) c
  join public.client_files f on f.id = c.client_file_id
  join public.imports i on i.id = f.import_id and i.client_id = f.client_id
  where i.id = p_import_id and i.status = 'confirmed' and i.files_copied_at is null
    and f.ready_at is null
  order by c.client_file_id
  limit 100;
$$;

create function public.publish_import_file(
  p_import_id uuid, p_file_id uuid, p_source_path text, p_target_path text,
  p_sha256 text, p_size_bytes integer
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  file public.client_files;
begin
  perform from public.clients c join public.imports i
    on i.client_id = c.id and i.organization_id = c.organization_id
  where i.id = p_import_id and i.status = 'confirmed'
  for share of c;
  if not found then raise no_data_found; end if;

  select f.* into file from public.client_files f
  join public.imports i on i.id = f.import_id and i.client_id = f.client_id and i.organization_id = f.organization_id
  where f.id = p_file_id and f.import_id = p_import_id and f.storage_path = p_target_path
  for update of f;
  if not found or not exists (
    select from public.import_folder_copies(p_import_id) c
    where c.client_file_id = p_file_id and c.source_path = p_source_path and c.target_path = p_target_path
  ) then
    raise exception 'invalid_import_destination' using errcode = '23514';
  end if;

  if file.ready_at is not null then
    if file.sha256 is distinct from p_sha256 or file.size_bytes is distinct from p_size_bytes then
      raise exception 'import_copy_mismatch' using errcode = '23514';
    end if;
    -- A delivery can straddle activation. Only reconciliation registers a missing version.
    if not exists (
      select from private.file_backup_versions
      where organization_id = file.organization_id and file_role = 'client-file'
        and source_id = file.id::text and revision = 1
    ) then return null; end if;
  else
    if not exists (
      select from storage.objects o where o.bucket_id = 'client-files' and o.name = file.storage_path
        and o.metadata ->> 'size' = p_size_bytes::text and o.metadata ->> 'mimetype' = file.mime_type
    ) then
      raise exception 'import_object_mismatch' using errcode = '23514';
    end if;

    -- Unread files can still carry the browser's original size and digest at confirmation.
    update public.client_files set ready_at = clock_timestamp(), sha256 = p_sha256, size_bytes = p_size_bytes
    where id = file.id;
  end if;
  return private.register_file_backup(file.organization_id, 'client-file', file.id::text, 1,
    file.storage_path, p_sha256, p_size_bytes, file.mime_type);
end;
$$;

create function public.complete_import_folder_copy(p_import_id uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.imports i set files_copied_at = clock_timestamp()
  where i.id = p_import_id and i.status = 'confirmed' and i.files_copied_at is null
    and not exists (select from public.client_files f where f.import_id = i.id and f.ready_at is null);
  return found or exists (
    select from public.imports where id = p_import_id and files_copied_at is not null
  );
end;
$$;

revoke all on function public.pending_import_copies, public.publish_import_file, public.complete_import_folder_copy
  from public, anon, authenticated;
grant execute on function public.pending_import_copies, public.publish_import_file, public.complete_import_folder_copy
  to service_role;
