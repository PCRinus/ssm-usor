alter table private.file_backup_versions
  add column storage_id uuid,
  add column storage_version text;

alter table private.deferred_file_removals
  add column claim_token uuid,
  add column due_at timestamptz not null default clock_timestamp(),
  add column removed_at timestamptz,
  add check (removed_at is null or claim_token is null);

create index deferred_file_removals_due on private.deferred_file_removals (due_at)
  where removed_at is null;

-- A reference can be published with recording off. Serialize new references, ledger
-- inserts and uploads with the first reservation, which survives the removal.
create function private.lock_removal_key(b text, k text)
returns void language plpgsql strict set search_path = '' as $$
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'file_removal_requires_read_committed';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(b || '/' || k, 0));
end;
$$;

create function private.reserve_removal_key()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform private.lock_removal_key(new.bucket, new.path);
  return new;
end;
$$;

create trigger reserve_removal_key before insert on private.deferred_file_removals
  for each row execute function private.reserve_removal_key();

create function private.require_available_key(b text, k text)
returns void language plpgsql strict set search_path = '' as $$
begin
  if b not in ('client-files', 'documents', 'work-accident-statements') then return; end if;
  perform private.lock_removal_key(b, k);
  if exists (select from private.deferred_file_removals where bucket = b and path = k) then
    raise exception 'file_backup_snapshot_path_conflict';
  end if;
end;
$$;

-- The bucket is generated. Pin only the object present at registration, never
-- whichever file happens to be there when the owner is deleted.
create function private.pin_removal_source()
returns trigger language plpgsql set search_path = '' as $$
declare
  source storage.objects;
begin
  if new.bucket = 'billing-invoices' then return null; end if;
  perform private.require_available_key(new.bucket, new.path);
  select * into source from storage.objects
  where bucket_id = new.bucket and name = new.path and archived_at is null
    and not is_delete_marker and not is_versioned and private.is_backup_uuid(version)
    and metadata ->> 'size' = new.size_bytes::text and metadata ->> 'mimetype' = new.content_type
  for share;
  if found then
    update private.file_backup_versions set storage_id = source.id, storage_version = source.version
    where version_id = new.version_id;
  end if;
  return null;
end;
$$;

create trigger pin_removal_source after insert on private.file_backup_versions
  for each row execute function private.pin_removal_source();

create function private.guard_file_reference()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  k text;
begin
  for i in 1..tg_nargs - 1 loop
    k := to_jsonb(new) ->> tg_argv[i];
    if k is not null and (tg_op = 'INSERT' or k is distinct from (to_jsonb(old) ->> tg_argv[i])) then
      perform private.require_available_key(tg_argv[0], k);
    end if;
  end loop;
  return null;
end;
$$;

create trigger guard_file_reference after insert or update on public.client_files
  for each row execute function private.guard_file_reference('client-files', 'storage_path');
create trigger guard_file_reference after insert or update on public.work_accident_evidence_files
  for each row execute function private.guard_file_reference('client-files', 'storage_path');
create trigger guard_file_reference after insert or update of docx_path, pdf_path on public.document_revisions
  for each row execute function private.guard_file_reference('documents', 'docx_path', 'pdf_path');
create trigger guard_file_reference after insert or update of storage_path on public.document_signed_copies
  for each row execute function private.guard_file_reference('documents', 'storage_path');
create trigger guard_file_reference after insert or update of pdf_path on public.client_evacuation_plans
  for each row execute function private.guard_file_reference('documents', 'pdf_path');
create trigger guard_file_reference after insert or update of storage_path on public.signed_sheets
  for each row execute function private.guard_file_reference('documents', 'storage_path');
create trigger guard_file_reference after insert or update of storage_path on public.test_sheets
  for each row execute function private.guard_file_reference('documents', 'storage_path');
create trigger guard_file_reference after insert or update of storage_path on public.itm_report_signings
  for each row execute function private.guard_file_reference('documents', 'storage_path');
create trigger guard_file_reference after insert or update of storage_path on public.agreement_signatures
  for each row execute function private.guard_file_reference('documents', 'storage_path');
create trigger guard_file_reference after insert or update of storage_path on public.employee_signing_agreements
  for each row execute function private.guard_file_reference('documents', 'storage_path');
create trigger guard_file_reference after insert or update of storage_path on public.employee_signing_agreement_versions
  for each row execute function private.guard_file_reference('documents', 'storage_path');
create trigger guard_file_reference after insert or update of storage_path on public.employee_signing_agreement_renewals
  for each row execute function private.guard_file_reference('documents', 'storage_path');
create trigger guard_file_reference after insert or update of signed_pdf_path, typed_copy_path, paper_original_path
  on public.work_accident_statements for each row execute function private.guard_file_reference(
    'work-accident-statements', 'signed_pdf_path', 'typed_copy_path', 'paper_original_path');
create trigger guard_file_reference after insert or update of storage_path, attested_original_path
  on public.work_accident_statement_signatures for each row execute function private.guard_file_reference(
    'work-accident-statements', 'storage_path', 'attested_original_path');

create function private.guard_storage_key()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (old.bucket_id, old.name) is distinct from (new.bucket_id, new.name) then
    perform private.require_available_key(old.bucket_id, old.name);
  end if;
  perform private.require_available_key(new.bucket_id, new.name);
  return null;
end;
$$;

create trigger guard_storage_key after insert or update of id, bucket_id, name, version, metadata,
  archived_at, is_delete_marker, is_versioned on storage.objects
  for each row execute function private.guard_storage_key();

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

create role file_removal_worker nologin;
grant file_removal_worker to authenticator;
grant usage on schema public, storage to file_removal_worker;

create function public.claim_deferred_file_removals()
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
    order by r.due_at limit 10 for update of r skip locked
  )
  update private.deferred_file_removals r
  set claim_token = gen_random_uuid(), due_at = clock_timestamp() + interval '5 minutes'
  from due where r.bucket = due.bucket and r.path = due.path
  returning r.organization_id, r.bucket, r.path, due.id, due.version, r.claim_token;
end;
$$;

create function private.leased_removal(o storage.objects)
returns boolean language sql stable security definer set search_path = '' as $$
  select storage.allow_only_operation('object.delete') and exists (select from private.file_backup_deployment)
    and exists (
      select from private.deferred_file_removals r
      where r.bucket = o.bucket_id and r.path = o.name and r.due_at > statement_timestamp()
        and o.id::text = nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-removal-object'
        and r.claim_token::text = nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-removal-claim'
        and private.removable_source(r, o)
    );
$$;

-- Storage rolls its RLS permission probe back and repeats the delete as service_role.
-- The header survives both passes. Only the committed delete consumes the lease.
create function private.finish_deferred_removal()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r private.deferred_file_removals;
begin
  perform private.lock_removal_key(old.bucket_id, old.name);
  select * into r from private.deferred_file_removals
  where bucket = old.bucket_id and path = old.name for update;
  if not found then
    if nullif(current_setting('request.headers', true), '')::jsonb ? 'x-removal-claim' then
      raise insufficient_privilege;
    end if;
    return old;
  end if;

  -- An ordinary batch may have listed this key before the deferral became visible.
  if not storage.allow_only_operation('object.delete') then return null; end if;
  if not exists (select from private.file_backup_deployment for share)
    or private.leased_removal(old) is not true or r.due_at <= clock_timestamp()
  then raise insufficient_privilege; end if;
  update private.deferred_file_removals set removed_at = clock_timestamp(), claim_token = null
  where bucket = old.bucket_id and path = old.name;
  return old;
end;
$$;

create trigger settle_deferred_removal before delete on storage.objects
  for each row when (old.bucket_id in ('documents', 'client-files', 'work-accident-statements'))
  execute function private.finish_deferred_removal();

revoke all on function private.lock_removal_key, private.reserve_removal_key, private.require_available_key,
  private.pin_removal_source, private.guard_file_reference, private.guard_storage_key,
  private.has_file_reference, private.removable_source, private.leased_removal,
  private.finish_deferred_removal, public.claim_deferred_file_removals
  from public, anon, authenticated, service_role;
grant execute on function public.claim_deferred_file_removals, private.leased_removal to file_removal_worker;

-- Storage's DELETE ... RETURNING requires SELECT. Neither policy admits a read operation.
grant select, delete on storage.objects to file_removal_worker;
create policy removal_visibility on storage.objects for select to file_removal_worker
  using (private.leased_removal(objects));
create policy removal_delete on storage.objects for delete to file_removal_worker
  using (private.leased_removal(objects));
