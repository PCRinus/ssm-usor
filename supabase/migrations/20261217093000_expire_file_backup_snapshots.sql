alter table private.file_backup_snapshots add column last_used_at timestamptz;

create or replace function public.capture_file_backup_snapshot(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  header jsonb;
begin
  if private.capture_file_backup_snapshot(p_id) is null then return null; end if;

  update private.file_backup_snapshots set last_used_at = clock_timestamp() where id = p_id
  returning jsonb_build_object('id', id, 'cutoff', cutoff, 'item_count', item_count, 'unknown_buckets', unknown_buckets)
  into strict header;

  with expired as (
    select id from private.file_backup_snapshots
    where greatest(cutoff, last_used_at) < statement_timestamp() - interval '7 days'
    order by cutoff, id limit 2 for update skip locked
  )
  delete from private.file_backup_snapshots s using expired where s.id = expired.id;

  return header;
end;
$$;

create or replace function public.file_backup_snapshot_page(p_id uuid, p_after bigint, p_limit integer)
returns jsonb language sql strict security definer set search_path = '' set timezone = 'UTC' as $$
  update private.file_backup_snapshots set last_used_at = clock_timestamp()
  where id = p_id and exists (select from private.file_backup_deployment)
  returning (
    select coalesce(jsonb_agg(i order by i.position), '[]')
    from private.file_backup_snapshot_page(p_id, p_after, p_limit) i
  );
$$;

create or replace function public.snapshot_file_obligations(p_id uuid, p_after bigint, p_limit integer)
returns jsonb language sql strict security definer set search_path = '' set timezone = 'UTC' as $$
  update private.file_backup_snapshots set last_used_at = clock_timestamp()
  where id = p_id and exists (select from private.file_backup_deployment)
  returning (
    select coalesce(jsonb_agg(jsonb_build_object(
      'position', i.position, 'obligation', private.file_backup_obligation(v, r)
    ) order by i.position), '[]')
    from private.file_backup_snapshot_page(p_id, p_after, p_limit) i
    left join private.file_backup_versions v on i.kind in ('file','history')
      and v.organization_id = i.organization_id and v.file_role = i.file_role
      and v.source_id = i.source_id and v.revision = i.revision
    left join private.file_backup_retirements r using (version_id)
  );
$$;
