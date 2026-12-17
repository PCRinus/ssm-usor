create index file_backup_snapshot_sheet_idx
  on private.file_backup_snapshot_items (snapshot_id, organization_id, file_role, source_id);

create function private.pin_snapshot_file(
  f private.file_backup_snapshot_items, p_object_id uuid, p_size_bytes bigint, p_content_type text, p_sha256 text
) returns uuid language plpgsql set search_path = '' as $$
declare
  registered uuid;
  issued_from uuid;
begin
  perform from storage.objects where id = p_object_id and bucket_id = f.bucket and name = f.path
    and archived_at is null and not is_delete_marker
    and metadata ->> 'size' = p_size_bytes::text and metadata ->> 'mimetype' = p_content_type
  for no key update;
  if not found then raise exception 'file_backup_snapshot_object_mismatch'; end if;

  registered := private.register_file_backup(f.organization_id, f.file_role, f.source_id, f.revision,
    f.path, p_sha256, p_size_bytes, p_content_type);

  -- Issuance alone may keep a retired draft's object under a second identity.
  if f.file_role in ('issued-word','issued-pdf') then
    select v.version_id into issued_from
    from public.document_revisions r
    join private.file_backup_versions v on v.organization_id = r.organization_id
      and v.source_id = r.id::text and v.revision = r.draft_save
    join private.file_backup_retirements t using (version_id)
    left join private.reconciled_file_objects o using (version_id)
    where r.id = f.source_id::uuid and coalesce(r.docx_path, r.pdf_path) = f.path
      and v.file_role = replace(f.file_role, 'issued-', 'draft-') and t.reason = 'replaced'
      and v.path = f.path and v.sha256 = p_sha256 and v.size_bytes = p_size_bytes and v.content_type = p_content_type
      and (o.object_id is null or o.object_id = p_object_id);
  end if;
  if not exists (select from private.file_backup_versions where version_id = registered and bucket = f.bucket)
    or exists (select from private.file_backup_retirements where version_id = registered)
    or exists (select from private.deferred_file_removals where bucket = f.bucket and path = f.path)
    or exists (
      select from private.file_backup_versions v where v.bucket = f.bucket and v.path = f.path
        and v.version_id <> registered and v.version_id is distinct from issued_from
    )
  then raise exception 'file_backup_snapshot_path_conflict'; end if;

  insert into private.reconciled_file_objects values (registered, p_object_id) on conflict do nothing;
  if not found and not exists (
    select from private.reconciled_file_objects where version_id = registered and object_id = p_object_id
  ) then raise exception 'file_backup_snapshot_object_mismatch'; end if;
  return registered;
end;
$$;

create or replace function private.register_snapshot_file(
  p_snapshot_id uuid, p_position bigint, p_object_id uuid, p_size_bytes bigint, p_content_type text, p_sha256 text
) returns uuid language plpgsql set search_path = '' as $$
declare
  f private.file_backup_snapshot_items;
begin
  if not exists (select from private.file_backup_deployment for share) then return null; end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'file_backup_snapshot_requires_read_committed';
  end if;
  select * into f from private.file_backup_snapshot_items
  where snapshot_id = p_snapshot_id and position = p_position for share;
  if not found then raise exception 'file_backup_snapshot_item_missing'; end if;
  if f.file_role in ('signed-sheet','test-sheet','itm-report')
    or f.kind <> 'file' or f.gap is not null or f.path is null or f.source_id is null
    or f.revision is null or f.revision < 1
    or (f.file_role <> 'invoice' and f.sha256 is null)
    or (f.file_role <> 'paper-original' and f.content_type is null)
    or (f.file_role = 'invoice' and f.source_id !~ '^[a-z]+_[A-Za-z0-9]+$')
  then raise exception 'file_backup_snapshot_unresolved'; end if;

  if p_object_id is null or p_size_bytes is null or p_size_bytes not between 1 and 9007199254740991
    or p_content_type is null or p_content_type !~ '^[A-Za-z0-9_.+-]+/[A-Za-z0-9_.+-]+$'
    or p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$'
    or (f.sha256 is not null and f.sha256 <> p_sha256)
    or (f.size_bytes is not null and f.size_bytes <> p_size_bytes)
    or (f.content_type is not null and f.content_type <> p_content_type)
    or (f.file_role = 'evacuation-plan' and p_size_bytes > 6000000)
    or (f.file_role = 'signed-copy' and p_size_bytes > 15728640)
    or (f.file_role = 'paper-original' and (p_size_bytes > 26214400 or p_content_type not in (
      'application/pdf', 'image/jpeg', 'image/png', 'application/msword', 'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )))
  then raise exception 'file_backup_snapshot_measurement_mismatch'; end if;

  if private.lock_snapshot_file(f) is not true then raise exception 'file_backup_snapshot_stale'; end if;
  return private.pin_snapshot_file(f, p_object_id, p_size_bytes, p_content_type, p_sha256);
end;
$$;

create function private.lock_sheet_signatures(f private.file_backup_snapshot_items)
returns table (id uuid, before_hash text, after_hash text)
language plpgsql set search_path = '' as $$
declare
  source uuid := f.source_id::uuid;
  client uuid;
begin
  if f.file_role = 'itm-report' then
    return query select e.id, e.digest_before, e.digest_after from public.itm_report_signatures e
      where e.itm_report_signing_id = source and e.organization_id = f.organization_id for share;
    return;
  end if;
  client := split_part(f.path, '/', 3)::uuid;
  if f.file_role = 'test-sheet' then
    return query select e.id, e.digest_before, e.digest_after from public.test_sheet_signatures e
      where e.test_sheet_id = source and e.organization_id = f.organization_id
        and e.client_id = client and e.method = 'electronic' for share;
    return;
  end if;

  -- Finalization can hold the training row while waiting for the sheet. Retry instead of deadlocking.
  return query
    select e.id, e.digest_before, e.digest_after
    from public.training_signatures e join public.signed_sheet_rows r
      on r.training_record_id = e.training_record_id and r.client_id = e.client_id
        and r.voided_at is not distinct from e.voided_at and not r.printed_as_text
    where r.signed_sheet_id = source and e.organization_id = f.organization_id
      and e.client_id = client and e.method = 'electronic'
    for share of e, r nowait;

  if exists (
    select from public.signed_sheet_rows r join public.signed_sheet_rows other
      on other.training_record_id = r.training_record_id and other.client_id = r.client_id
        and other.voided_at is not distinct from r.voided_at and not other.printed_as_text
    where r.signed_sheet_id = source and other.signed_sheet_id <> source and not r.printed_as_text
  ) then raise exception 'file_backup_snapshot_stale'; end if;
end;
$$;

create function private.register_snapshot_sheet(p_resolution jsonb)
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
    if item.path is null and not coalesce(transitions[n-1], false) and not coalesce(transitions[n], false)
    then raise exception 'file_backup_snapshot_unresolved'; end if;
    item.path := v ->> 'path';
    item_position := item.position;
    version_id := private.pin_snapshot_file(item, (v ->> 'object_id')::uuid,
      (v ->> 'size_bytes')::bigint, item.content_type, v ->> 'sha256');
    return next;
  end loop;
end;
$$;

revoke all on function private.pin_snapshot_file, private.lock_sheet_signatures, private.register_snapshot_sheet
  from public, anon, authenticated, service_role;
