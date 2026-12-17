alter table private.file_backup_versions
  add column storage_id uuid,
  add column storage_version text;

create index deferred_file_removals_pending on private.deferred_file_removals (coalesce(last_offered_at, requested_at), bucket, path)
  where removed_at is null;

-- Pin only the object present at registration, never whichever file happens to be
-- there when the owner is deleted. Its lock makes a removal wait until the live
-- reference check can see this publication. Read the queue only once the lock is held.
create function private.pin_removal_source()
returns trigger language plpgsql set search_path = '' as $$
declare
  source storage.objects;
begin
  select * into source from storage.objects
  where bucket_id = new.bucket and name = new.path and archived_at is null
    and not is_delete_marker and not is_versioned and private.is_backup_uuid(version)
    and metadata ->> 'size' = new.size_bytes::text and metadata ->> 'mimetype' = new.content_type
  for share;
  if exists (select from private.deferred_file_removals q where q.bucket = new.bucket and q.path = new.path) then
    raise exception 'file_backup_snapshot_path_conflict';
  end if;
  if source.id is not null then
    update private.file_backup_versions set storage_id = source.id, storage_version = source.version
    where version_id = new.version_id;
  end if;
  return null;
end;
$$;

create trigger pin_removal_source after insert on private.file_backup_versions
  for each row execute function private.pin_removal_source();

-- A queued key is never reused, even after removal. A late upload would be an orphan.
create function private.guard_queued_key()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select from private.deferred_file_removals q
    where (q.bucket, q.path) in ((new.bucket_id, new.name), (old.bucket_id, old.name))
  ) then
    raise exception 'file_backup_snapshot_path_conflict';
  end if;
  return null;
end;
$$;

create trigger guard_queued_key after insert or update of id, bucket_id, name, version, metadata,
  archived_at, is_delete_marker, is_versioned on storage.objects
  for each row execute function private.guard_queued_key();

create function private.has_file_reference(b text, k text)
returns boolean language sql stable set search_path = '' as $$
  select case b
    when 'client-files' then exists (
      select from public.client_files where storage_path = k
      union all select from public.work_accident_evidence_files where storage_path = k
    )
    when 'documents' then exists (
      select from public.document_revisions where docx_path = k or pdf_path = k
      union all select from public.document_signed_copies where storage_path = k
      union all select from public.client_evacuation_plans where pdf_path = k
      union all select from public.signed_sheets where storage_path = k
      union all select from public.test_sheets where storage_path = k
      union all select from public.itm_report_signings where storage_path = k
      union all select from public.agreement_signatures where storage_path = k
      union all select from public.employee_signing_agreements where storage_path = k
      union all select from public.employee_signing_agreement_versions where storage_path = k
      union all select from public.employee_signing_agreement_renewals where storage_path = k
      -- Older signed PDFs can have only digest evidence. Only a client sweep defers them.
      union all select from public.clients where split_part(k, '/', 2) in
        ('signed-sheets','test-sheets','signing-agreements') and id::text = split_part(k, '/', 3)
    )
    when 'work-accident-statements' then exists (
      select from public.work_accident_statements where k in (signed_pdf_path, typed_copy_path, paper_original_path)
      union all select from public.work_accident_statement_signatures where k in (storage_path, attested_original_path)
    )
    else true end;
$$;

create function private.removable_source(r private.deferred_file_removals, o storage.objects)
returns boolean language sql stable set search_path = '' as $$
  select r.removed_at is null and r.bucket = o.bucket_id and r.path = o.name
    and o.archived_at is null and not o.is_delete_marker and not o.is_versioned
    and exists (select from storage.buckets where id = r.bucket and not public and versioning_status = 'DISABLED')
    and not exists (select from storage.objects where bucket_id = r.bucket and name = r.path and id <> o.id)
    and (
      select count(*) > 0 and count(distinct v.sha256) = 1 and count(distinct v.source_id) = 1
        and bool_and((
          v.organization_id = r.organization_id and v.storage_id = o.id and v.storage_version = o.version
          and (p.object_id is null or p.object_id = o.id)
          and v.size_bytes::text = o.metadata ->> 'size' and v.content_type = o.metadata ->> 'mimetype'
          and v.verified_at is not null and v.claim_token is null and v.claim_until is null
          and t.marker_verified_at is not null and t.marker_claim_token is null
          and v.file_role in ('client-file', 'accident-evidence', 'draft-word', 'draft-pdf', 'issued-word',
            'issued-pdf', 'signed-copy', 'evacuation-plan', 'signed-sheet', 'test-sheet', 'signing-agreement',
            'signed', 'typed-copy', 'attested-original', 'paper-original')
          and case when v.file_role in ('signed-sheet', 'test-sheet', 'signing-agreement') then
            t.reason = 'deleted' and split_part(v.path, '/', 2) = v.file_role || 's'
              and private.is_backup_uuid(split_part(v.path, '/', 3))
            else private.is_backup_uuid(split_part(v.path, '/', 2))
          end
        ) is true)
      from private.file_backup_versions v
      left join private.file_backup_retirements t using (version_id)
      left join private.reconciled_file_objects p using (version_id)
      where v.bucket = r.bucket and v.path = r.path
    )
    and not private.has_file_reference(r.bucket, r.path);
$$;

-- A held or queued object leaves only through this check, in the same transaction as its
-- receipt. Returning null skips the row, so a stale or mixed batch still removes the rest.
create function private.settle_file_removal()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r private.deferred_file_removals;
begin
  select * into r from private.deferred_file_removals q
  where q.bucket = old.bucket_id and q.path = old.name for update;
  if not found then
    -- The request may not have committed yet.
    if private.holds_file(old.bucket_id, old.name) then return null; end if;
    return old;
  end if;

  perform from private.file_backup_deployment for share;
  if not found or current_setting('transaction_isolation') <> 'read committed'
    -- Deleting the row outside the Storage API would strand the bytes.
    or (storage.allow_only_operation('object.delete') or storage.allow_only_operation('object.delete_many')) is not true
    or private.removable_source(r, old) is not true
  then return null; end if;

  update private.deferred_file_removals q set removed_at = clock_timestamp()
  where q.bucket = old.bucket_id and q.path = old.name;
  return old;
end;
$$;

create trigger settle_file_removal before delete on storage.objects
  for each row execute function private.settle_file_removal();

create function public.due_deferred_file_removals(p_limit integer)
returns table (bucket text, path text)
language sql strict security definer set search_path = '' as $$
  -- A failing batch must not starve later files or reset the age used by monitoring.
  with due as (
    select r.bucket, r.path
    from private.deferred_file_removals r
    join storage.objects o on o.bucket_id = r.bucket and o.name = r.path
    where r.removed_at is null and exists (select from private.file_backup_deployment)
      and private.removable_source(r, o)
    order by coalesce(r.last_offered_at, r.requested_at), r.bucket, r.path
    limit greatest(0, least(p_limit, 100))
    for update of r skip locked
  )
  update private.deferred_file_removals r set last_offered_at = clock_timestamp()
  from due where r.bucket = due.bucket and r.path = due.path
  returning r.bucket, r.path;
$$;

revoke all on function private.pin_removal_source, private.guard_queued_key, private.has_file_reference,
  private.removable_source, private.settle_file_removal, public.due_deferred_file_removals
  from public, anon, authenticated, service_role;
grant execute on function public.due_deferred_file_removals to service_role;
