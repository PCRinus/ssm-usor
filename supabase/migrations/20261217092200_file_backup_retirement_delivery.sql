alter table private.file_backup_retirements
  add column marker_due_at timestamptz not null default statement_timestamp(),
  add column marker_claim_token uuid,
  add column marker_verified_at timestamptz,
  add check (marker_verified_at is null or marker_claim_token is null);

create index file_backup_retirement_due_idx
  on private.file_backup_retirements (marker_due_at, version_id)
  where marker_verified_at is null;

create role file_backup_retirement_writer nologin;
grant file_backup_retirement_writer to authenticator;
grant usage on schema public to file_backup_retirement_writer;

create function public.claim_file_backup_retirements()
returns table (claim_token uuid, retirement jsonb)
language sql security definer set search_path = '' set timezone = 'UTC' as $$
  with due as (
    select version_id from private.file_backup_retirements
    where exists (select from private.file_backup_deployment)
      and marker_verified_at is null and marker_due_at <= statement_timestamp()
    order by marker_due_at, version_id
    limit 10
    for update skip locked
  )
  update private.file_backup_retirements r
  set marker_claim_token = gen_random_uuid(), marker_due_at = clock_timestamp() + interval '5 minutes'
  from due join private.file_backup_versions v using (version_id)
  where r.version_id = due.version_id
  returning r.marker_claim_token, jsonb_build_object(
    'organizationId', v.organization_id, 'versionId', r.version_id, 'reason', r.reason, 'retiredAt', r.retired_at
  );
$$;

create function public.complete_file_backup_retirement(p_version_id uuid, p_claim_token uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  -- A lock wait can outlast the lease.
  perform from private.file_backup_retirements
  where version_id = p_version_id and marker_claim_token = p_claim_token
    and exists (select from private.file_backup_deployment)
  for update;
  if not found then return false; end if;
  update private.file_backup_retirements
  set marker_verified_at = clock_timestamp(), marker_claim_token = null
  where version_id = p_version_id and marker_claim_token = p_claim_token
    and marker_due_at > clock_timestamp() and exists (select from private.file_backup_deployment);
  return found;
end;
$$;

revoke all on function public.claim_file_backup_retirements, public.complete_file_backup_retirement
  from public, anon, authenticated, service_role;
grant execute on function public.claim_file_backup_retirements, public.complete_file_backup_retirement
  to file_backup_retirement_writer;
