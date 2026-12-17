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
  last_offered_at timestamptz,
  removed_at timestamptz,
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

-- While recording, even a verified source must outlive its retirement marker, so it can
-- only leave through the removal queue. A restored ledger still holds unverified bytes.
create function private.holds_file(b text, k text)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select from private.file_backup_versions
    where bucket = b and path = k
      and (verified_at is null or exists (select from private.file_backup_deployment))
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

revoke all on function private.holds_file, private.retire_deleted_files
  from public, anon, authenticated, service_role;

create trigger retire_signed_sheet_files after delete on public.signed_sheets
  for each row execute function private.retire_deleted_files('signed-sheet');
create trigger retire_test_sheet_files after delete on public.test_sheets
  for each row execute function private.retire_deleted_files('test-sheet');
create trigger retire_agreement_files after delete on public.agreement_signatures
  for each row execute function private.retire_deleted_files('signing-agreement');
