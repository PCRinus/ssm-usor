-- A late cleanup of a pre-activation upload may already have its key. Keep the
-- measured object pinned even after the snapshot is discarded.
create table private.reconciled_file_objects (
  version_id uuid primary key references private.file_backup_versions on delete cascade,
  object_id uuid not null
);
create index reconciled_file_objects_by_object on private.reconciled_file_objects (object_id);
revoke all on private.reconciled_file_objects from public, anon, authenticated, service_role;

create function private.keep_reconciled_file()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select from private.reconciled_file_objects o join private.file_backup_versions v using (version_id)
    where o.object_id = old.id and v.verified_at is null
  ) then raise exception 'reconciled_file_pending' using errcode = '23514'; end if;
  return coalesce(new, old);
end;
$$;

create trigger keep_reconciled_file
  before delete or update of id, bucket_id, name, version, metadata, archived_at, is_delete_marker on storage.objects
  for each row when (old.bucket_id in ('documents', 'client-files', 'billing-invoices', 'work-accident-statements'))
  execute function private.keep_reconciled_file();

create function private.lock_snapshot_document(f private.file_backup_snapshot_items, client uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  doc uuid := split_part(f.path, '/', 3)::uuid;
  accident uuid;
  dossier boolean;
  r public.document_revisions;
begin
  select work_accident_case_id into accident from public.client_documents where id = doc;
  if accident is not null then
    perform from public.work_accident_cases
    where id = accident and organization_id = f.organization_id and client_id = client and deleting_at is null
    for share;
    if not found then return false; end if;
  end if;
  select type_key = 'accident_dossier' into dossier from public.client_documents
  where id = doc and client_id = client and organization_id = f.organization_id
    and work_accident_case_id is not distinct from accident for share;
  if not found then return false; end if;

  select * into r from public.document_revisions
  where id = f.source_id::uuid and organization_id = f.organization_id and document_id = doc
    and (docx_path is null) = dossier and starts_with(split_part(f.path, '/', 4), revision || '-')
  for share;
  if not found then return false; end if;

  if f.file_role = 'signed-copy' then
    perform from public.document_signed_copies c
    join public.document_signed_copy_counts n using (revision_id)
    where c.revision_id = r.id and c.organization_id = f.organization_id and c.document_id = doc
      and r.status in ('issued','superseded') and n.attachments = f.revision
      and c.storage_path = f.path and c.sha256 = f.sha256 for share of c, n;
    return found;
  end if;
  if r.status = 'draft' then
    return f.revision = r.draft_save and f.sha256 = r.draft_sha256
      and case when dossier then f.file_role = 'draft-pdf' and f.path = r.pdf_path
               else f.file_role = 'draft-word' and f.path = r.docx_path end;
  end if;
  return f.revision = 1 and (
    (f.file_role = 'issued-word' and f.path = r.docx_path and f.sha256 = r.docx_sha256)
    or (f.file_role = 'issued-pdf' and f.path = r.pdf_path and f.sha256 = r.pdf_sha256)
  );
end;
$$;

create function private.lock_snapshot_statement(f private.file_backup_snapshot_items, client uuid, accident uuid)
returns boolean language plpgsql set search_path = '' as $$
declare
  s public.work_accident_statements;
  original public.work_accident_statement_signatures;
  typed public.work_accident_statement_signatures;
begin
  select * into s from public.work_accident_statements
  where id = f.source_id::uuid and organization_id = f.organization_id and client_id = client
    and case_id = accident and f.revision = 1 and starts_with(f.path, storage_prefix || '/')
  for share;
  if not found then return false; end if;
  if f.file_role = 'paper-original' then
    return s.paper_original_path = f.path and s.paper_sha256 = f.sha256;
  end if;

  select * into original from public.work_accident_statement_signatures
  where statement_id = s.id and case_id = accident and organization_id = f.organization_id
    and client_id = client and document = 'statement' for share;
  select * into typed from public.work_accident_statement_signatures
  where statement_id = s.id and case_id = accident and organization_id = f.organization_id
    and client_id = client and document = 'typed_copy' for share;
  -- Filing changes signed_pdf_path to the attestation but keeps the declarant's PDF live.
  if f.file_role = 'signed' then
    return s.signed_at is not null and s.signed_pdf_path = coalesce(typed.attested_original_path, original.storage_path)
      and original.storage_path = f.path and original.digest_after = f.sha256;
  end if;
  return s.filed_at is not null and s.typed_copy_path = typed.storage_path and (
    (f.file_role = 'typed-copy' and typed.storage_path = f.path and typed.digest_after = f.sha256)
    or (f.file_role = 'attested-original' and original.storage_path is not null and s.signed_at is not null
      and s.signed_pdf_path = f.path and typed.attested_original_path = f.path and typed.attested_original_digest = f.sha256)
  );
end;
$$;

create function private.lock_snapshot_file(f private.file_backup_snapshot_items)
returns boolean language plpgsql set search_path = '' as $$
declare
  client uuid;
  accident uuid;
  workplace uuid;
  source uuid;
begin
  if f.file_role = 'invoice' then
    perform from public.billing_invoices where stripe_invoice_id = f.source_id and organization_id = f.organization_id
      and issued_at is not null and pdf_path = f.path and f.revision = 1 for share;
    return found;
  end if;
  source := f.source_id::uuid;
  if f.file_role = 'itm-report' then
    perform from public.itm_report_signings where id = source and organization_id = f.organization_id
      and version = f.revision and storage_path = f.path and digest = f.sha256
      and starts_with(f.path, format('%s/itm-reports/%s-%s/%s-v', organization_id, year, half, id)) for share;
    return found;
  end if;

  -- Archived-client deletion locks the client before disabling evidence triggers.
  client := split_part(f.path, '/', case when f.file_role in ('signed-sheet','test-sheet','signing-agreement')
    then 3 else 2 end)::uuid;
  perform from public.clients where id = client and organization_id = f.organization_id for share;
  if not found then return false; end if;

  if f.file_role in ('accident-evidence','signed','typed-copy','attested-original','paper-original') then
    accident := split_part(f.path, '/', 4)::uuid;
    perform from public.work_accident_cases
    where id = accident and client_id = client and organization_id = f.organization_id and deleting_at is null
    for share;
    if not found then return false; end if;
  end if;
  case f.file_role
    when 'signed-sheet' then
      perform from public.signed_sheets where id = source and organization_id = f.organization_id and client_id = client
        and version = f.revision and storage_path = f.path and digest = f.sha256
        and starts_with(f.path, format('%s/signed-sheets/%s/%s/%s-%s/v', organization_id, client, employee_id, domain, sequence))
      for share;
    when 'test-sheet' then
      perform from public.test_sheets where id = source and organization_id = f.organization_id and client_id = client
        and version = f.revision and storage_path = f.path and digest = f.sha256
        and starts_with(f.path, format('%s/test-sheets/%s/%s/%s/v', organization_id, client, employee_id, test_result_id))
      for share;
    when 'signing-agreement' then
      perform from public.agreement_signatures where id = source and organization_id = f.organization_id and client_id = client
        and storage_path = f.path and digest_after = f.sha256 and employee_id::text = split_part(f.path, '/', 4)
        and f.revision = case party when 'employee' then 1 when 'employer' then 2 end for share;
    when 'client-file' then
      perform from public.client_files where id = source and organization_id = f.organization_id and client_id = client
        and ready_at is not null and f.revision = 1 and storage_path = f.path and sha256 = f.sha256
        and size_bytes = f.size_bytes and mime_type = f.content_type for share;
    when 'accident-evidence' then
      perform from public.work_accident_evidence_files where id = source and organization_id = f.organization_id
        and client_id = client and case_id = accident and ready_at is not null and deleting_at is null
        and f.revision = 1 and storage_path = f.path and sha256 = f.sha256
        and size_bytes = f.size_bytes and mime_type = f.content_type for share;
    when 'evacuation-plan' then
      workplace := split_part(f.path, '/', 4)::uuid;
      perform from public.client_workplaces
      where id = workplace and organization_id = f.organization_id and client_id = client for share;
      if not found then return false; end if;
      perform from public.client_evacuation_plans where id = source and organization_id = f.organization_id
        and client_id = client and workplace_id = workplace and version = f.revision
        and pdf_path = f.path and pdf_sha256 = f.sha256 for share;
    when 'draft-word','draft-pdf','issued-word','issued-pdf','signed-copy' then
      return private.lock_snapshot_document(f, client);
    when 'signed','typed-copy','attested-original','paper-original' then
      return private.lock_snapshot_statement(f, client, accident);
    else return false;
  end case;
  return found;
end;
$$;

drop index private.file_backup_document_path_idx;
create index file_backup_paths_idx on private.file_backup_versions (bucket, path);

create function private.register_snapshot_file(
  p_snapshot_id uuid, p_position bigint, p_object_id uuid, p_size_bytes bigint, p_content_type text, p_sha256 text
) returns uuid language plpgsql set search_path = '' as $$
declare
  f private.file_backup_snapshot_items;
  registered uuid;
  issued_from uuid;
begin
  if not exists (select from private.file_backup_deployment for share) then return null; end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'file_backup_snapshot_requires_read_committed';
  end if;
  select * into f from private.file_backup_snapshot_items
  where snapshot_id = p_snapshot_id and position = p_position for share;
  if not found then raise exception 'file_backup_snapshot_item_missing'; end if;
  if f.kind <> 'file' or f.gap is not null or f.path is null or f.source_id is null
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

revoke all on function private.keep_reconciled_file, private.lock_snapshot_document, private.lock_snapshot_statement,
  private.lock_snapshot_file, private.register_snapshot_file from public, anon, authenticated, service_role;
