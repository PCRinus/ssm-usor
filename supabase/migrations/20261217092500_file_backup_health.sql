create role file_backup_monitor nologin;
grant file_backup_monitor to authenticator;
grant usage on schema public to file_backup_monitor;

create function public.file_backup_health()
returns jsonb language sql stable security definer set search_path = '' set timezone = 'UTC' as $$
  with targets as (
    select committed_at, verified_at,
      file_role in (
        'signed-sheet', 'test-sheet', 'itm-report', 'signing-agreement', 'issued-word', 'issued-pdf',
        'signed-copy', 'signed', 'typed-copy', 'attested-original', 'paper-original', 'invoice'
      ) as priority
    from private.file_backup_versions
  ), deadlines as (
    select *, committed_at + case when priority then interval '5 minutes' else interval '15 minutes' end as deadline
    from targets
  ), copies as (
    select count(*) as versions,
      count(*) filter (where verified_at is null) as pending,
      count(*) filter (where verified_at is null and committed_at <= statement_timestamp() - interval '30 minutes') as overdue,
      min(committed_at) filter (where verified_at is null) as oldest,
      count(*) filter (where priority and due) as priority_due,
      count(*) filter (where priority and due and verified_at <= deadline) as priority_on_time,
      count(*) filter (where not priority and due) as other_due,
      count(*) filter (where not priority and due and verified_at <= deadline) as other_on_time
    from (
      select *, deadline > statement_timestamp() - interval '24 hours' and deadline <= statement_timestamp() as due
      from deadlines
    ) cohort
  ), markers as (
    select count(*) filter (where reason = 'deleted') as deletions,
      count(*) filter (where marker_verified_at is null) as pending,
      min(retired_at) filter (where marker_verified_at is null) as oldest
    from private.file_backup_retirements
  ), removals as (
    select count(*) as pending, min(requested_at) as oldest
    from private.deferred_file_removals where removed_at is null
  )
  select jsonb_build_object(
    'observedAt', statement_timestamp(),
    'versionCount', copies.versions, 'deletionCount', markers.deletions,
    'pendingCopies', copies.pending, 'overdueCopies', copies.overdue, 'oldestPendingAt', copies.oldest,
    'pendingMarkers', markers.pending, 'oldestMarkerAt', markers.oldest,
    'pendingRemovals', removals.pending, 'oldestRemovalAt', removals.oldest,
    'priority', jsonb_build_object('due', copies.priority_due, 'onTime', copies.priority_on_time),
    'other', jsonb_build_object('due', copies.other_due, 'onTime', copies.other_on_time)
  )
  from copies cross join markers cross join removals
  where exists (select from private.file_backup_deployment);
$$;

revoke all on function public.file_backup_health() from public, anon, authenticated, service_role;
grant execute on function public.file_backup_health() to file_backup_monitor;
