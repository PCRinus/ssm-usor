create or replace function public.dispatch_file_backups(p_limit integer)
returns table (version_id uuid)
language sql strict security definer set search_path = '' as $$
  with due as (
    select v.version_id from private.file_backup_versions v
    where exists (select from private.file_backup_deployment)
      and v.verified_at is null and v.dispatch_at <= statement_timestamp()
      and (v.claim_until is null or v.claim_until <= statement_timestamp())
    order by v.dispatch_at, v.version_id
    limit greatest(0, least(p_limit, 1000))
    for update skip locked
  )
  update private.file_backup_versions v
  set dispatch_at = statement_timestamp() + case
    when v.committed_at <= statement_timestamp() - interval '24 hours' then interval '6 hours'
    when v.committed_at <= statement_timestamp() - interval '30 minutes' then interval '1 hour'
    else interval '5 minutes'
  end
  from due where v.version_id = due.version_id
  returning v.version_id;
$$;
