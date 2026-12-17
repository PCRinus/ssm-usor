drop function backup_inventory.file_backup_retention_inventory(uuid);
drop schema backup_inventory;
drop role file_backup_inventory_reader;

-- Scope credentials by Worker. Primary removal must never be available to the copy Worker.
grant execute on function public.dispatch_file_backups(integer), public.claim_file_backup_retirements(),
  public.complete_file_backup_retirement(uuid, uuid) to file_backup_copier;

revoke execute on function public.dispatch_file_backups(integer) from file_backup_dispatcher;
revoke execute on function public.claim_file_backup_retirements(),
  public.complete_file_backup_retirement(uuid, uuid) from file_backup_retirement_writer;
revoke usage on schema public from file_backup_dispatcher, file_backup_retirement_writer;
drop role file_backup_dispatcher, file_backup_retirement_writer;

create or replace function public.claim_file_backup_retirements()
returns table (claim_token uuid, retirement jsonb)
language sql security definer set search_path = '' set timezone = 'UTC' as $$
  with due as (
    select version_id from private.file_backup_retirements
    where exists (select from private.file_backup_deployment)
      and marker_verified_at is null and marker_due_at <= statement_timestamp()
    order by marker_due_at, version_id
    limit 100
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

create or replace function public.claim_deferred_file_removals()
returns table (organization_id uuid, bucket text, path text, object_id uuid, object_version text, claim_token uuid)
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('transaction_isolation') <> 'read committed'
    or not exists (select from private.file_backup_deployment for share) then return; end if;
  return query
  with due as (
    select r.bucket, r.path, o.id, o.version
    from private.deferred_file_removals r
    join storage.objects o on o.bucket_id = r.bucket and o.name = r.path
    where r.removed_at is null and r.due_at <= statement_timestamp() and private.removable_source(r, o)
    order by r.due_at limit 100 for update of r skip locked
  )
  update private.deferred_file_removals r
  set claim_token = gen_random_uuid(), due_at = clock_timestamp() + interval '5 minutes'
  from due where r.bucket = due.bucket and r.path = due.path
  returning r.organization_id, r.bucket, r.path, due.id, due.version, r.claim_token;
end;
$$;
