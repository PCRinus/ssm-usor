create role file_backup_reconciler nologin;
grant file_backup_reconciler to authenticator;
grant usage on schema public, storage to file_backup_reconciler;

create function public.capture_file_backup_snapshot(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
begin
  if private.capture_file_backup_snapshot(p_id) is null then return null; end if;
  return (
    select jsonb_build_object('id', id, 'cutoff', cutoff, 'item_count', item_count, 'unknown_buckets', unknown_buckets)
    from private.file_backup_snapshots where id = p_id
  );
end;
$$;

create function public.file_backup_snapshot_page(p_id uuid, p_after bigint, p_limit integer)
returns jsonb language sql stable strict security definer set search_path = '' set timezone = 'UTC' as $$
  select (select coalesce(jsonb_agg(i order by i.position), '[]')
          from private.file_backup_snapshot_page(p_id, p_after, p_limit) i)
  from private.file_backup_snapshots where id = p_id and exists (select from private.file_backup_deployment);
$$;

create function private.snapshot_sheet_prefix(p_path text)
returns text language sql immutable strict set search_path = '' as $$
  select substring(p_path from '^(.*v)[1-9][0-9]*(?:-[0-9a-f]{8})?\.pdf$');
$$;

create index file_backup_snapshot_prefix_idx
  on private.file_backup_snapshot_items (private.snapshot_sheet_prefix(path), snapshot_id)
  where kind = 'file' and file_role in ('signed-sheet','test-sheet','itm-report');
create index file_backup_snapshot_path_idx on private.file_backup_snapshot_items (bucket, path, snapshot_id)
  where kind = 'file' and gap is null;

create function private.snapshot_sheet_candidate(p_prefix text, p_path text)
returns text language sql immutable strict set search_path = '' as $$
  select case
    when not starts_with(p_path, p_prefix) then null
    when split_part(p_prefix, '/', 2) = 'itm-reports' and p_path = p_prefix || '1.pdf' then '1'
    when split_part(p_prefix, '/', 2) = 'itm-reports' and starts_with(p_path, p_prefix || '1-') then null
    else substring(substr(p_path, length(p_prefix) + 1) from '^([1-9][0-9]*)-[0-9a-f]{8}\.pdf$')
  end;
$$;

-- Each key is a captured revision. Only a JSON null permits searching for a digest at that revision.
create function private.snapshot_sheet_slots(p_id uuid, p_prefix text)
returns setof jsonb language sql stable set search_path = '' as $$
  select jsonb_object_agg(i.revision::text, i.path) filter (where i.kind <> 'signature')
  from private.file_backup_snapshot_items f
  join private.file_backup_snapshot_items i using (snapshot_id, organization_id, file_role, source_id)
  where (p_id is null or f.snapshot_id = p_id)
    and f.kind = 'file' and f.file_role in ('signed-sheet','test-sheet','itm-report')
    and private.snapshot_sheet_prefix(f.path) = p_prefix
    and private.is_backup_uuid(f.source_id) and split_part(p_prefix, '/', 1) = f.organization_id::text
    and split_part(p_prefix, '/', 2) = f.file_role || 's'
    and case when f.file_role = 'itm-report' then
      split_part(p_prefix, '/', 3) ~ '^(20[0-9]{2}|2100)-[12]$'
      and split_part(p_prefix, '/', 4) = f.source_id || '-v' and cardinality(string_to_array(p_prefix,'/')) = 4
    else
      private.is_backup_uuid(split_part(p_prefix, '/', 3)) and private.is_backup_uuid(split_part(p_prefix, '/', 4))
      and split_part(p_prefix, '/', 6) = 'v' and cardinality(string_to_array(p_prefix,'/')) = 6
      and case when f.file_role = 'test-sheet' then private.is_backup_uuid(split_part(p_prefix, '/', 5))
        when split_part(p_prefix, '/', 5) ~ '^(ssm|su)-[1-9][0-9]{0,4}$'
          then split_part(split_part(p_prefix, '/', 5), '-', 2)::integer <= 32767
        else false end
    end
  group by f.snapshot_id, f.position
  having count(*) filter (where i.kind = 'file') = 1
    and count(*) filter (where i.kind <> 'signature') = f.revision
    and count(distinct i.revision) = f.revision
    and count(distinct i.signature_id) = count(*) filter (where i.kind = 'signature')
    and (f.file_role <> 'itm-report' or count(*) filter (where i.kind = 'signature') = f.revision - 1)
    and bool_and((
      i.gap is null and i.bucket = 'documents' and i.content_type = 'application/pdf' and i.size_bytes is null
      and case when i.kind = 'file' then i.version_prefix is null else i.version_prefix = p_prefix end
      and case when i.kind = 'signature' then
        i.revision is null and i.path is null and private.is_backup_uuid(i.signature_id::text)
        and i.digest_before ~ '^[0-9a-f]{64}$' and i.sha256 ~ '^[0-9a-f]{64}$'
      else
        i.revision between 1 and f.revision and i.signature_id is null and i.digest_before is null
        and (i.path is null or private.snapshot_sheet_candidate(p_prefix, i.path) = i.revision::text)
        and (i.sha256 is null or (i.path is not null and i.sha256 ~ '^[0-9a-f]{64}$'))
        and case when i.kind = 'file' then i.sha256 is not null
                 else i.revision < f.revision and (f.file_role <> 'itm-report' or i.path is null) end
      end
    ) is true);
$$;

create function private.snapshot_sheet_includes(slots jsonb, prefix text, path text)
returns boolean language sql immutable strict set search_path = '' as $$
  select slots -> private.snapshot_sheet_candidate(prefix, path) in ('null'::jsonb, to_jsonb(path));
$$;

create function public.snapshot_sheet_paths(p_id uuid, p_prefix text, p_after text)
returns jsonb language sql stable security definer set search_path = '' set timezone = 'UTC' as $$
  with scope as materialized (
    select slots from private.snapshot_sheet_slots(p_id, p_prefix) slots
    where p_id is not null and exists (select from private.file_backup_deployment)
  ), page as (
    select o.name collate "C" as name from storage.objects o
    where o.bucket_id = 'documents' and o.archived_at is null and not o.is_delete_marker
      -- In the Storage index collation, a colon immediately follows the last decimal digit.
      and o.name collate "C" > coalesce(p_after, p_prefix) and o.name collate "C" < p_prefix || ':'
      and exists (select from scope where private.snapshot_sheet_includes(slots, p_prefix, o.name))
    order by 1 limit 1001
  ), names as (
    select array_agg(name order by name) as paths from page
  )
  select jsonb_build_object('paths', coalesce(paths[1:1000], '{}'),
    'next', case when cardinality(paths) > 1000 then paths[1000] end)
  from names where exists (select from scope
    where p_after is null or private.snapshot_sheet_includes(slots, p_prefix, p_after));
$$;

-- Capture validates the exact writer paths and omits unfinished reservations. Only
-- sheet history can authorize a key that is not already named by the snapshot.
create function private.snapshot_backup_source(p_id uuid, p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path = '' set timezone = 'UTC' as $$
  select exists (select from private.file_backup_deployment) and (
    exists (
      select from private.file_backup_snapshot_items i
      where (p_id is null or i.snapshot_id = p_id)
        and i.kind = 'file' and i.gap is null and i.bucket = p_bucket and i.path = p_path
        and split_part(i.path, '/', 1) = i.organization_id::text
        and case i.bucket
          when 'documents' then i.file_role in ('signing-agreement','draft-word','issued-word','draft-pdf',
            'issued-pdf','signed-copy','evacuation-plan')
          when 'client-files' then i.file_role in ('client-file','accident-evidence')
          when 'billing-invoices' then i.file_role = 'invoice' and i.source_id ~ '^[a-z]+_[A-Za-z0-9]+$'
          when 'work-accident-statements' then i.file_role in ('signed','typed-copy','attested-original','paper-original')
            and split_part(i.path, '/', 6) = i.source_id
            and i.path ~ ('^[^/]+/[^/]+/work-accidents/[^/]+/statements/[^/]+/' ||
              case when i.file_role = 'paper-original' then 'paper-original-[0-9a-f]{32}'
                   else i.file_role || '-[0-9a-f]{8}\.pdf' end || '$')
          else false end
    ) or (p_bucket = 'documents' and exists (
      select from private.snapshot_sheet_slots(p_id, private.snapshot_sheet_prefix(p_path)) slots
      where private.snapshot_sheet_includes(slots, private.snapshot_sheet_prefix(p_path), p_path)
    ))
  );
$$;

revoke all on function private.snapshot_sheet_prefix, private.snapshot_sheet_candidate,
  private.snapshot_sheet_slots, private.snapshot_sheet_includes, private.snapshot_backup_source
  from public, anon, authenticated, service_role;
grant execute on function private.snapshot_backup_source to file_backup_reconciler;
grant select on storage.objects to file_backup_reconciler;

create policy "reconciler downloads captured sources" on storage.objects
  for select to file_backup_reconciler
  using (storage.allow_only_operation('object.get_authenticated') and archived_at is null and not is_delete_marker
    and private.snapshot_backup_source(null, bucket_id, name));

create function public.snapshot_object_metadata(p_id uuid, p_bucket text, p_path text)
returns jsonb language sql stable strict security definer set search_path = '' set timezone = 'UTC' as $$
  select jsonb_build_object('object_id', id, 'bucket', bucket_id, 'path', name,
    'content_type', metadata ->> 'mimetype', 'size_bytes', (metadata ->> 'size')::bigint)
  from storage.objects where bucket_id = p_bucket and name = p_path and archived_at is null and not is_delete_marker
    and private.snapshot_backup_source(p_id, p_bucket, p_path);
$$;

create function public.register_snapshot_file(
  p_snapshot_id uuid, p_position bigint, p_object_id uuid, p_size_bytes bigint, p_content_type text, p_sha256 text
) returns uuid language sql security definer set search_path = '' set timezone = 'UTC' as $$
  select private.register_snapshot_file(p_snapshot_id, p_position, p_object_id, p_size_bytes, p_content_type, p_sha256);
$$;

create or replace function private.register_snapshot_sheet(p_resolution jsonb)
returns table (item_position bigint, version_id uuid)
language plpgsql set search_path = '' as $$
declare
  slots private.file_backup_snapshot_items[];
  evidence private.file_backup_snapshot_items[];
  f private.file_backup_snapshot_items;
  item private.file_backup_snapshot_items;
  versions jsonb[];
  v jsonb;
  prefix text;
  itm boolean;
  live jsonb;
  transitions boolean[];
  matches integer;
  n integer;
begin
  if not exists (select from private.file_backup_deployment for share) then return; end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'file_backup_snapshot_requires_read_committed';
  end if;
  if p_resolution -> 'ok' is distinct from 'true'::jsonb
    or jsonb_typeof(p_resolution -> 'versions') is distinct from 'array'
    or jsonb_typeof(p_resolution -> 'signatures') is distinct from 'array'
  then raise exception 'file_backup_snapshot_unresolved'; end if;

  select array_agg(i order by i.revision) filter (where i.kind <> 'signature'),
         array_agg(i) filter (where i.kind = 'signature')
  into slots, evidence
  from (
    select * from private.file_backup_snapshot_items
    where snapshot_id = (p_resolution ->> 'snapshot_id')::uuid
      and organization_id = (p_resolution ->> 'organization_id')::uuid
      and file_role = p_resolution ->> 'file_role' and source_id = p_resolution ->> 'source_id'
      and file_role in ('signed-sheet','test-sheet','itm-report')
    for share
  ) i;

  if slots is null then raise exception 'file_backup_snapshot_item_missing'; end if;
  f := slots[cardinality(slots)];
  itm := f.file_role = 'itm-report';
  if f.kind <> 'file' or f.revision is distinct from cardinality(slots)
    or f.path is null or f.sha256 is null or f.gap is not null or f.version_prefix is not null
    or jsonb_array_length(p_resolution -> 'versions') <> f.revision
    or jsonb_array_length(p_resolution -> 'signatures') <> coalesce(cardinality(evidence), 0)
    or (itm and jsonb_array_length(p_resolution -> 'signatures') <> f.revision - 1)
  then raise exception 'file_backup_snapshot_unresolved'; end if;
  if private.lock_snapshot_file(f) is not true then raise exception 'file_backup_snapshot_stale'; end if;

  prefix := case when itm then format('%s/itm-reports/%s/%s-v', f.organization_id, split_part(f.path,'/',3), f.source_id)
    else array_to_string((string_to_array(f.path, '/'))[1:5], '/') || '/v' end;
  select array_agg(value order by (value ->> 'revision')::integer) into versions
  from jsonb_array_elements(p_resolution -> 'versions');

  for n in 1..f.revision loop
    item := slots[n];
    v := versions[n];
    if item.gap is not null or item.bucket <> 'documents' or item.content_type is distinct from 'application/pdf'
      or item.size_bytes is not null or item.signature_id is not null or item.digest_before is not null
      or item.revision is distinct from n
      or (n < f.revision and (item.kind <> 'history' or item.version_prefix is distinct from prefix
        or (itm and item.path is not null) or (item.path is null and item.sha256 is not null)))
    then raise exception 'file_backup_snapshot_unresolved'; end if;

    if (v @> jsonb_build_object('position', item.position, 'revision', n,
          'bucket', item.bucket, 'content_type', item.content_type)
      and private.is_backup_uuid(v ->> 'object_id')
      and jsonb_typeof(v -> 'size_bytes') = 'number' and (v ->> 'size_bytes')::bigint between 1 and 9007199254740991
      and jsonb_typeof(v -> 'sha256') = 'string' and v ->> 'sha256' ~ '^[0-9a-f]{64}$'
      and (item.sha256 is null or item.sha256 = v ->> 'sha256')
      and (item.path is null or item.path = v ->> 'path')
      and starts_with(v ->> 'path', prefix)
      and case when itm and n = 1 then v ->> 'path' = prefix || '1.pdf'
        else substr(v ->> 'path', length(prefix) + 1) ~ ('^' || n || '-[0-9a-f]{8}\.pdf$') end
    ) is not true then raise exception 'file_backup_snapshot_measurement_mismatch'; end if;
  end loop;

  select coalesce(jsonb_object_agg(id, jsonb_build_array(before_hash, after_hash)), '{}')
  into live from private.lock_sheet_signatures(f);

  foreach item in array coalesce(evidence, '{}') loop
    if item.gap is not null or item.bucket <> 'documents' or item.content_type is distinct from 'application/pdf'
      or item.size_bytes is not null or item.path is not null or item.revision is not null
      or item.version_prefix is distinct from prefix or item.digest_before = item.sha256
      or live -> item.signature_id::text is distinct from jsonb_build_array(item.digest_before, item.sha256)
    then raise exception 'file_backup_snapshot_stale'; end if;
    live := live - item.signature_id::text;

    select count(*), min(k) into matches, n from generate_series(1, f.revision - 1) k
    where versions[k] ->> 'sha256' = item.digest_before and versions[k+1] ->> 'sha256' = item.sha256;
    if matches <> 1 or transitions[n] or not (p_resolution -> 'signatures' @> jsonb_build_array(
      jsonb_build_object('position', item.position, 'signature_id', item.signature_id,
        'before_position', slots[n].position, 'after_position', slots[n+1].position)
    )) then raise exception 'file_backup_snapshot_unresolved'; end if;
    transitions[n] := true;
  end loop;
  if live <> '{}' then raise exception 'file_backup_snapshot_stale'; end if;

  for n in 1..f.revision loop
    item := slots[n];
    v := versions[n];
    if item.sha256 is null and not coalesce(transitions[n-1], false) and not coalesce(transitions[n], false)
    then raise exception 'file_backup_snapshot_unresolved'; end if;
    item.path := v ->> 'path';
    item_position := item.position;
    version_id := private.pin_snapshot_file(item, (v ->> 'object_id')::uuid,
      (v ->> 'size_bytes')::bigint, item.content_type, v ->> 'sha256');
    return next;
  end loop;
end;
$$;

create function public.register_snapshot_sheet(p_resolution jsonb)
returns jsonb language sql security definer set search_path = '' set timezone = 'UTC' as $$
  select jsonb_agg(r order by r.item_position) from private.register_snapshot_sheet(p_resolution) r;
$$;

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

create function public.snapshot_file_obligations(p_id uuid, p_after bigint, p_limit integer)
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

revoke all on function private.file_backup_obligation from public, anon, authenticated, service_role;
revoke all on function public.capture_file_backup_snapshot, public.file_backup_snapshot_page,
  public.snapshot_sheet_paths, public.snapshot_object_metadata, public.register_snapshot_file,
  public.register_snapshot_sheet, public.snapshot_file_obligations from public, anon, authenticated, service_role;
grant execute on function public.capture_file_backup_snapshot, public.file_backup_snapshot_page,
  public.snapshot_sheet_paths, public.snapshot_object_metadata, public.register_snapshot_file,
  public.register_snapshot_sheet, public.snapshot_file_obligations to file_backup_reconciler;
