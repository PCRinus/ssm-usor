create function private.is_backup_uuid(value text)
returns boolean language sql immutable strict set search_path = '' as $$
  select value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or value in ('00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-ffff-ffff-ffffffffffff');
$$;
revoke all on function private.is_backup_uuid from public, anon, authenticated, service_role;

-- Stripe invoice and refund IDs are text. All other sources keep their canonical UUID spelling.
alter table private.file_backup_versions
  alter column source_id type text using source_id::text,
  drop constraint file_backup_versions_file_role_check,
  add column content_type text not null default 'application/pdf'
    check (content_type ~ '^[A-Za-z0-9_.+-]+/[A-Za-z0-9_.+-]+$'),
  add column bucket text generated always as (
    case
      when file_role in ('signed-sheet', 'test-sheet', 'itm-report', 'signing-agreement',
                         'draft-word', 'draft-pdf', 'issued-word', 'issued-pdf', 'signed-copy', 'evacuation-plan')
        then 'documents'
      when file_role in ('client-file', 'accident-evidence') then 'client-files'
      when file_role = 'invoice' then 'billing-invoices'
      when file_role in ('signed', 'typed-copy', 'attested-original', 'paper-original')
        then 'work-accident-statements'
    end
  ) stored not null,
  add constraint file_backup_source_identity check (
    case when file_role = 'invoice' then source_id ~ '^[a-z]+_[A-Za-z0-9]+$'
         else private.is_backup_uuid(source_id) end
  ),
  add constraint file_backup_revision check (
    case when file_role in ('client-file', 'accident-evidence', 'invoice') then revision = 1
         when file_role = 'signing-agreement' then revision <= 2
         else true end
  ),
  add constraint file_backup_safe_path check (path ~ '^[^/]+(/[A-Za-z0-9_-][A-Za-z0-9_.-]*)+$'),
  -- Storage access follows a claim, so exclude temporary ID photos before granting the lease.
  add constraint file_backup_statement_path check (
    bucket <> 'work-accident-statements' or (
      private.is_backup_uuid(split_part(path, '/', 2))
      and private.is_backup_uuid(split_part(path, '/', 4))
      and split_part(path, '/', 6) = source_id
      and path ~ ('^[^/]+/[^/]+/work-accidents/[^/]+/statements/[^/]+/' ||
        case when file_role = 'paper-original' then 'paper-original'
             else file_role || '-[0-9a-f]{8}\.pdf' end || '$')
    )
  );

alter table private.file_backup_versions alter column content_type drop default;

create function private.register_file_backup(
  p_organization_id uuid, p_file_role text, p_source_id text, p_revision integer,
  p_path text, p_sha256 text, p_size_bytes bigint, p_content_type text
) returns uuid
language plpgsql set search_path = '' as $$
declare
  registered uuid;
begin
  if not exists (select from private.file_backup_deployment) then return null; end if;

  insert into private.file_backup_versions (
    organization_id, file_role, source_id, revision, path, sha256, size_bytes, content_type
  ) values (
    p_organization_id, p_file_role, p_source_id, p_revision, p_path, p_sha256, p_size_bytes, p_content_type
  ) on conflict (organization_id, file_role, source_id, revision) do nothing
  returning version_id into registered;
  if found then return registered; end if;

  -- A competing registration can commit while the insert waits. Read it in a fresh snapshot.
  select version_id into registered from private.file_backup_versions
  where organization_id = p_organization_id and file_role = p_file_role
    and source_id = p_source_id and revision = p_revision
    and path = p_path and sha256 = p_sha256 and size_bytes = p_size_bytes
    and content_type = p_content_type;
  if not found then raise exception 'file_backup_version_mismatch'; end if;
  return registered;
end;
$$;

revoke all on function private.register_file_backup from public, anon, authenticated, service_role;

create or replace function private.register_signed_file_backup(
  p_organization_id uuid, p_file_role text, p_source_id uuid, p_revision integer,
  p_path text, p_sha256 text, p_size_bytes bigint
) returns uuid
language sql set search_path = '' as $$
  select private.register_file_backup(
    p_organization_id, p_file_role, p_source_id::text, p_revision,
    p_path, p_sha256, p_size_bytes, 'application/pdf'
  );
$$;

create or replace function public.claim_file_backup(p_version_id uuid)
returns table (status text, claim_token uuid, claim_until timestamptz, organization_id uuid, manifest jsonb)
-- A replay must serialize the same commit time even if a different session claims it.
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  v private.file_backup_versions;
begin
  select * into v from private.file_backup_versions
  where version_id = p_version_id and exists (select from private.file_backup_deployment)
  for update;
  if not found then return; end if;
  if v.verified_at is not null then
    status := 'verified';
  elsif v.claim_until > clock_timestamp() then
    status := 'busy';
  else
    status := 'claimed';
    organization_id := v.organization_id;
    claim_token := gen_random_uuid();
    claim_until := clock_timestamp() + interval '5 minutes';
    update private.file_backup_versions
    set claim_token = claim_file_backup.claim_token, claim_until = claim_file_backup.claim_until
    where version_id = p_version_id;
    manifest := jsonb_build_object(
      'versionId', v.version_id, 'organizationId', v.organization_id,
      'fileRole', v.file_role, 'sourceId', v.source_id, 'revision', v.revision,
      'bucket', v.bucket, 'path', v.path, 'sha256', v.sha256,
      'sizeBytes', v.size_bytes, 'contentType', v.content_type, 'committedAt', v.committed_at
    );
  end if;
  return next;
end;
$$;

drop policy "copier reads only leased documents" on storage.objects;
drop function private.claimed_backup_source(text);
drop index private.file_backup_claimed_path_idx;

create index file_backup_claimed_path_idx on private.file_backup_versions (bucket, path)
  where claim_token is not null;

create function private.claimed_backup_source(p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from private.file_backup_deployment)
    and exists (
      select from private.file_backup_versions
      where bucket = p_bucket and path = p_path and claim_token is not null
        and claim_until > statement_timestamp()
    );
$$;

revoke all on function private.claimed_backup_source from public, anon, authenticated, service_role;
grant execute on function private.claimed_backup_source to file_backup_copier;

create policy "copier reads only leased sources" on storage.objects
  for select to file_backup_copier
  using (private.claimed_backup_source(bucket_id, name));

create or replace function private.replayed_sheet_backup(
  p_organization_id uuid, p_file_role text, p_source_id uuid, p_revision integer,
  p_path text, p_digest text, p_size_bytes bigint
) returns uuid
language plpgsql set search_path = '' as $$
declare
  stored private.file_backup_versions;
begin
  if not exists (select from private.file_backup_deployment) then return null; end if;
  select * into stored from private.file_backup_versions
  where organization_id = p_organization_id and file_role = p_file_role
    and source_id = p_source_id::text and revision = p_revision and path = p_path;
  if not found then return null; end if;
  if stored.sha256 is distinct from p_digest or stored.size_bytes is distinct from p_size_bytes
     or stored.content_type <> 'application/pdf' then
    raise exception 'file_backup_version_mismatch';
  end if;
  return stored.version_id;
end;
$$;

-- A 4xx tells the API to discard the upload. Once evidence exists, even a missing
-- ledger entry must preserve the signed PDF. An unsigned candidate can simply lose a race.
create function private.committed_signature_backup(
  p_organization_id uuid, p_file_role text, p_source_id uuid, p_revision integer,
  p_path text, p_digest text, p_size_bytes bigint
) returns uuid
language plpgsql set search_path = '' as $$
declare
  registered uuid;
begin
  if not exists (select from private.file_backup_deployment) then return null; end if;
  select version_id into registered from private.file_backup_versions
  where organization_id = p_organization_id and file_role = p_file_role
    and source_id = p_source_id::text and revision = p_revision and path = p_path
    and sha256 = p_digest and size_bytes = p_size_bytes and content_type = 'application/pdf';
  if not found then
    raise sqlstate 'PT500' using message = 'file_backup_version_mismatch';
  end if;
  return registered;
end;
$$;
revoke all on function private.committed_signature_backup from public, anon, authenticated, service_role;

create or replace function public.finalize_signature(
  p_request_id uuid,
  p_document_id uuid,
  p_version integer,
  p_path text,
  p_evidence jsonb,
  p_size_bytes bigint,
  p_row_id uuid default null,
  p_noted_rows uuid[] default '{}'
) returns table (committed boolean, backup_version_id uuid)
language plpgsql security definer
set search_path = ''
as $$
declare
  q public.signature_requests;
  e public.training_signatures;
  role_name text;
  path_prefix text;
begin
  if p_size_bytes is null or p_size_bytes not between 1 and 9007199254740991 then
    raise exception 'invalid_signed_file_size' using errcode = '23514';
  end if;
  e := jsonb_populate_record(null::public.training_signatures, p_evidence);
  -- Editing an ITM report locks its round before voiding the requests.
  perform from public.itm_report_signings g
  join public.signature_requests r on r.itm_report_signing_id = g.id
  where r.id = p_request_id for update of g;
  select * into q from public.signature_requests where id = p_request_id for update;
  if not found or q.slot is distinct from e.slot then
    raise exception 'request_not_pending' using errcode = 'SIG08';
  end if;

  role_name := case
    when q.training_record_id is not null then 'signed-sheet'
    when q.test_sheet_id is not null then 'test-sheet'
    when q.itm_report_signing_id is not null then 'itm-report'
  end;

  -- A response may be lost after commit, even if a later signer has since advanced the PDF.
  if q.state = 'signed' and q.signing_session_id = e.signing_session_id
     and q.signer_account_id = e.signer_account_id and exists (
       select from public.training_signatures
       where request_id = q.id and digest_after = e.digest_after and digest_before = e.digest_before
       union all
       select from public.test_sheet_signatures
       where request_id = q.id and digest_after = e.digest_after and digest_before = e.digest_before
       union all
       select from public.itm_report_signatures
       where request_id = q.id and digest_after = e.digest_after and digest_before = e.digest_before
     ) then
    backup_version_id := private.committed_signature_backup(
      q.organization_id, role_name, p_document_id, p_version + 1, p_path, e.digest_after, p_size_bytes
    );
    committed := true;
    return next;
    return;
  end if;
  if q.state <> 'pending' then
    raise exception 'request_not_pending' using errcode = 'SIG08';
  end if;

  committed := false;
  if q.training_record_id is not null then
    perform from public.signed_sheet_rows
    where id = p_row_id and signed_sheet_id = p_document_id
      and training_record_id = q.training_record_id and voided_at is null
    for update;
    if not found then
      raise exception 'request_not_pending' using errcode = 'SIG08';
    end if;
    update public.signed_sheets
    set storage_path = p_path, digest = e.digest_after, version = version + 1,
        certified_at = coalesce(certified_at, e.signed_at)
    where id = p_document_id and client_id = q.client_id and organization_id = q.organization_id
      and version = p_version and digest = e.digest_before
    returning format('%s/signed-sheets/%s/%s/%s-%s/v%s-',
      organization_id, client_id, employee_id, domain, sequence, version) into path_prefix;
    if not found then return next; return; end if;

    update public.signed_sheet_rows set void_noted_at = e.signed_at
    where signed_sheet_id = p_document_id and id = any(p_noted_rows)
      and voided_at is not null and void_noted_at is null;
    insert into public.training_signatures (
      organization_id, client_id, training_record_id, slot, request_id, method,
      signer_account_id, signer_name, signer_job_title, channel, address, signed_at,
      digest_before, digest_after, certificate_serial, client_ip, user_agent, signing_session_id
    ) values (
      q.organization_id, q.client_id, q.training_record_id, q.slot, q.id, 'electronic',
      e.signer_account_id, e.signer_name, e.signer_job_title, e.channel, e.address, e.signed_at,
      e.digest_before, e.digest_after, e.certificate_serial, e.client_ip, e.user_agent, e.signing_session_id
    );
  elsif q.test_sheet_id is not null then
    update public.test_sheets
    set storage_path = p_path, digest = e.digest_after, version = version + 1,
        certified_at = coalesce(certified_at, e.signed_at)
    where id = p_document_id and id = q.test_sheet_id and organization_id = q.organization_id
      and version = p_version and digest = e.digest_before
    returning format('%s/test-sheets/%s/%s/%s/v%s-',
      organization_id, client_id, employee_id, test_result_id, version) into path_prefix;
    if not found then return next; return; end if;

    insert into public.test_sheet_signatures (
      organization_id, client_id, test_sheet_id, slot, request_id, method,
      signer_account_id, signer_name, signer_job_title, channel, address, signed_at,
      digest_before, digest_after, certificate_serial, client_ip, user_agent, signing_session_id
    ) values (
      q.organization_id, q.client_id, q.test_sheet_id, q.slot, q.id, 'electronic',
      e.signer_account_id, e.signer_name, e.signer_job_title, e.channel, e.address, e.signed_at,
      e.digest_before, e.digest_after, e.certificate_serial, e.client_ip, e.user_agent, e.signing_session_id
    );
  elsif q.itm_report_signing_id is not null then
    update public.itm_report_signings
    set storage_path = p_path, digest = e.digest_after, version = version + 1,
        certified_at = coalesce(certified_at, e.signed_at)
    where id = p_document_id and id = q.itm_report_signing_id and organization_id = q.organization_id
      and version = p_version and digest = e.digest_before and voided_at is null
    returning format('%s/itm-reports/%s-%s/%s-v%s-',
      organization_id, year, half, id, version) into path_prefix;
    if not found then return next; return; end if;

    insert into public.itm_report_signatures (
      organization_id, itm_report_signing_id, slot, request_id,
      signer_account_id, signer_name, signer_job_title, channel, address, signed_at,
      digest_before, digest_after, certificate_serial, client_ip, user_agent, signing_session_id
    ) values (
      q.organization_id, q.itm_report_signing_id, q.slot, q.id,
      e.signer_account_id, e.signer_name, e.signer_job_title, e.channel, e.address, e.signed_at,
      e.digest_before, e.digest_after, e.certificate_serial, e.client_ip, e.user_agent, e.signing_session_id
    );
  else
    raise exception 'request_not_pending' using errcode = 'SIG08';
  end if;
  if not starts_with(p_path, path_prefix) or substr(p_path, length(path_prefix) + 1) !~ '^[0-9a-f]{8}\.pdf$' then
    raise exception 'invalid_signed_file_path';
  end if;
  backup_version_id := private.register_signed_file_backup(
    q.organization_id, role_name, p_document_id, p_version + 1, p_path, e.digest_after, p_size_bytes
  );
  committed := true;
  return next;
end;
$$;
