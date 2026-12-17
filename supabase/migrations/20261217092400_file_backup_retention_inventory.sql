create role file_backup_inventory_reader nologin;

-- Schema usage would also expose this trigger's default PUBLIC execute grant.
revoke execute on function private.check_work_accident_medical_declaration() from public;
grant usage on schema private to file_backup_inventory_reader;

create function private.file_backup_obligation(v private.file_backup_versions, r private.file_backup_retirements)
returns jsonb language sql stable set search_path = '' as $$
  select case when v.version_id is not null then jsonb_build_object(
    'manifest', jsonb_build_object(
      'versionId', v.version_id, 'organizationId', v.organization_id,
      'fileRole', v.file_role, 'sourceId', v.source_id, 'revision', v.revision,
      'bucket', v.bucket, 'path', v.path, 'sha256', v.sha256,
      'sizeBytes', v.size_bytes, 'contentType', v.content_type, 'committedAt', v.committed_at
    ),
    'verifiedAt', v.verified_at,
    'retirement', case when r.version_id is not null then jsonb_build_object(
      'organizationId', v.organization_id, 'versionId', v.version_id, 'reason', r.reason, 'retiredAt', r.retired_at
    ) end
  ) end;
$$;

revoke all on function private.file_backup_obligation from public, anon, authenticated, service_role;

create or replace function public.snapshot_file_obligations(p_id uuid, p_after bigint, p_limit integer)
returns jsonb language sql stable strict security definer set search_path = '' set timezone = 'UTC' as $$
  select (
    select coalesce(jsonb_agg(jsonb_build_object(
      'position', i.position, 'obligation', private.file_backup_obligation(v, r)
    ) order by i.position), '[]')
    from private.file_backup_snapshot_page(p_id, p_after, p_limit) i
    left join private.file_backup_versions v on i.kind in ('file','history')
      and v.organization_id = i.organization_id and v.file_role = i.file_role
      and v.source_id = i.source_id and v.revision = i.revision
    left join private.file_backup_retirements r using (version_id)
  )
  from private.file_backup_snapshots where id = p_id and exists (select from private.file_backup_deployment);
$$;

create function private.file_backup_retention_inventory(p_snapshot_id uuid)
returns table ("position" bigint, entry jsonb)
language sql stable strict security definer set search_path = '' set timezone = 'UTC' as $$
  with positions as (
    select i.position, v.version_id, i.gap is null
      and (i.kind = 'file' or exists (
        select from private.file_backup_snapshot_items f
        where f.snapshot_id = i.snapshot_id and f.kind = 'file'
          and f.organization_id = i.organization_id and f.file_role = i.file_role and f.source_id = i.source_id
          and f.file_role in ('signed-sheet','test-sheet','itm-report') and f.bucket = i.bucket
          and private.snapshot_sheet_prefix(f.path) = i.version_prefix
      ))
      and case when i.kind = 'signature' then i.signature_id is not null and i.revision is null
      else
        v.version_id is not null and v.bucket = i.bucket
        and (v.path = i.path or (i.kind = 'history' and i.path is null))
        and (i.kind <> 'history' or private.snapshot_sheet_candidate(i.version_prefix, v.path) = i.revision::text)
        and (i.sha256 is null or i.sha256 = v.sha256)
        and (i.size_bytes is null or i.size_bytes = v.size_bytes)
        and (i.content_type is null or i.content_type = v.content_type)
      end as valid
    from private.file_backup_snapshot_items i
    left join private.file_backup_versions v on i.kind in ('file','history')
      and v.organization_id = i.organization_id and v.file_role = i.file_role
      and v.source_id = i.source_id and v.revision = i.revision
    where i.snapshot_id = p_snapshot_id
  ), header as (
    select s.id, s.cutoff, s.item_count from private.file_backup_snapshots s
    where s.id = p_snapshot_id and exists (select from private.file_backup_deployment)
      and cardinality(s.unknown_buckets) = 0
      and s.item_count = (select count(*) from positions)
      and not exists (select from positions where valid is not true or position not between 1 and s.item_count)
      and not exists (select from private.file_backup_versions where verified_at is null)
      and not exists (select from private.file_backup_retirements where marker_verified_at is null)
  )
  select 0::bigint, jsonb_build_object(
    'kind', 'header', 'snapshotId', id, 'cutoff', cutoff, 'itemCount', item_count,
    'versionCount', (select count(*) from private.file_backup_versions),
    'retirementCount', (select count(*) from private.file_backup_retirements)
  ) from header
  union all
  select p.position, jsonb_build_object('kind', 'position', 'position', p.position, 'versionId', p.version_id)
  from header cross join positions p
  union all
  select item_count + row_number() over (order by v.version_id),
    jsonb_build_object('kind', 'version', 'obligation', private.file_backup_obligation(v, r))
  from header cross join private.file_backup_versions v
  left join private.file_backup_retirements r using (version_id);
$$;

revoke all on function private.file_backup_retention_inventory from public, anon, authenticated, service_role;
grant execute on function private.file_backup_retention_inventory to file_backup_inventory_reader;
