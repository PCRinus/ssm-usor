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

create function private.retire_file_backup(
  p_organization_id uuid, p_version_id uuid, p_reason text, p_retired_at timestamptz
) returns void language plpgsql set search_path = '' as $$
begin
  if not exists (select from private.file_backup_deployment) then return; end if;
  if not exists (
    select from private.file_backup_versions
    where organization_id = p_organization_id and version_id = p_version_id
  ) then
    raise exception 'file_backup_version_not_found' using errcode = 'P0002';
  end if;

  insert into private.file_backup_retirements (version_id, reason, retired_at)
  values (p_version_id, p_reason, p_retired_at)
  on conflict (version_id) do nothing;
end;
$$;

-- The current row no longer names earlier PDFs. Even a missing Storage object
-- must have its retirement recorded against the original source identity.
create function private.retire_deleted_signature_files()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  deleted_at timestamptz := clock_timestamp();
begin
  if exists (select from private.file_backup_deployment) then
    perform private.retire_file_backup(old.organization_id, v.version_id, 'deleted', deleted_at)
    from private.file_backup_versions v
    where v.organization_id = old.organization_id and v.file_role = tg_argv[0]
      and v.source_id = old.id::text;
  end if;
  return null;
end;
$$;

create trigger retire_signed_sheet_files after delete on public.signed_sheets
  for each row execute function private.retire_deleted_signature_files('signed-sheet');
create trigger retire_test_sheet_files after delete on public.test_sheets
  for each row execute function private.retire_deleted_signature_files('test-sheet');
create trigger retire_agreement_files after delete on public.agreement_signatures
  for each row execute function private.retire_deleted_signature_files('signing-agreement');

-- Keep the fresh snapshot after a delete that waited for a concurrent publication.
create function private.file_backup_source_held(p_bucket text, p_path text)
returns boolean language sql volatile set search_path = '' as $$
  select exists (
    select from private.file_backup_versions
    where bucket = p_bucket and path = p_path and verified_at is null
  );
$$;

create function private.defer_file_removal(p_organization_id uuid, p_bucket text, p_path text)
returns boolean language plpgsql set search_path = '' as $$
begin
  if not private.file_backup_source_held(p_bucket, p_path) then return false; end if;

  if exists (select from private.file_backup_deployment) then
    insert into private.deferred_file_removals (organization_id, bucket, path)
    values (p_organization_id, p_bucket, p_path)
    on conflict (bucket, path) do nothing;
  end if;
  return true;
end;
$$;

alter function public.delete_archived_client(uuid, uuid) set schema private;

revoke all on function private.delete_archived_client, private.retire_file_backup,
  private.retire_deleted_signature_files, private.file_backup_source_held, private.defer_file_removal
  from public, anon, authenticated, service_role;

create function public.delete_archived_client(p_organization_id uuid, p_client_id uuid)
returns table (bucket text, path text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  select o.bucket, o.path
  from private.delete_archived_client(p_organization_id, p_client_id) o
  where not private.defer_file_removal(p_organization_id, o.bucket, o.path)
  order by o.bucket, o.path;
end;
$$;

revoke all on function public.delete_archived_client from public, anon, authenticated;
grant execute on function public.delete_archived_client to service_role;
