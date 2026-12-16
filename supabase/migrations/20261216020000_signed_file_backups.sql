-- Only the deployment owner can install this marker. Session settings and JWT claims
-- are caller-controlled, and restored data must not enable recording.
create table private.file_backup_deployment (
  enabled boolean primary key check (enabled)
);

create table private.file_backup_versions (
  version_id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  file_role text not null check (file_role in ('signed-sheet', 'test-sheet', 'itm-report')),
  source_id uuid not null,
  revision integer not null check (revision > 0),
  path text not null check (split_part(path, '/', 1) = organization_id::text),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  -- The Worker must read the byte count as an exact JavaScript number (Number.MAX_SAFE_INTEGER).
  size_bytes bigint not null check (size_bytes between 1 and 9007199254740991),
  committed_at timestamptz not null default clock_timestamp(),
  dispatch_at timestamptz not null default clock_timestamp(),
  claim_token uuid,
  claim_until timestamptz,
  verified_at timestamptz,
  unique (organization_id, file_role, source_id, revision),
  check ((claim_token is null) = (claim_until is null)),
  check (verified_at is null or claim_token is null)
);

revoke all on private.file_backup_deployment, private.file_backup_versions
  from public, anon, authenticated, service_role;

create index file_backup_dispatch_idx on private.file_backup_versions (dispatch_at, version_id)
  where verified_at is null;

create function private.register_signed_file_backup(
  p_organization_id uuid, p_file_role text, p_source_id uuid, p_revision integer,
  p_path text, p_sha256 text, p_size_bytes bigint
) returns uuid
language plpgsql set search_path = '' as $$
declare
  registered uuid;
begin
  if not exists (select from private.file_backup_deployment) then return null; end if;

  insert into private.file_backup_versions (
    organization_id, file_role, source_id, revision, path, sha256, size_bytes
  ) values (
    p_organization_id, p_file_role, p_source_id, p_revision, p_path, p_sha256, p_size_bytes
  ) on conflict (organization_id, file_role, source_id, revision) do nothing
  returning version_id into registered;
  if found then return registered; end if;

  -- A competing registration can commit while the insert waits. Read it in a fresh snapshot.
  select version_id into registered from private.file_backup_versions
  where organization_id = p_organization_id and file_role = p_file_role
    and source_id = p_source_id and revision = p_revision
    and path = p_path and sha256 = p_sha256 and size_bytes = p_size_bytes;
  if not found then raise exception 'file_backup_version_mismatch'; end if;
  return registered;
end;
$$;

revoke all on function private.register_signed_file_backup(uuid, text, uuid, integer, text, text, bigint)
  from public, anon, authenticated, service_role;

create function public.dispatch_file_backups(p_limit integer)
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
  set dispatch_at = clock_timestamp() + interval '5 minutes'
  from due where v.version_id = due.version_id
  returning v.version_id;
$$;

create function public.claim_file_backup(p_version_id uuid)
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
      'bucket', 'documents', 'path', v.path, 'sha256', v.sha256,
      'sizeBytes', v.size_bytes, 'contentType', 'application/pdf', 'committedAt', v.committed_at
    );
  end if;
  return next;
end;
$$;

create function public.complete_file_backup(p_version_id uuid, p_claim_token uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  -- Check expiry after acquiring the lock, even when the caller waited past its deadline.
  perform from private.file_backup_versions
  where version_id = p_version_id and claim_token = p_claim_token
    and exists (select from private.file_backup_deployment)
  for update;
  if not found then return false; end if;
  update private.file_backup_versions
  set verified_at = clock_timestamp(), claim_token = null, claim_until = null
  where version_id = p_version_id and claim_token = p_claim_token and claim_until > clock_timestamp();
  return found;
end;
$$;

revoke all on function public.dispatch_file_backups(integer),
  public.claim_file_backup(uuid), public.complete_file_backup(uuid, uuid)
  from public, anon, authenticated, service_role;

drop function public.finalize_signature(uuid, uuid, integer, text, jsonb, uuid, uuid[]);

create function public.finalize_signature(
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
    if exists (select from private.file_backup_deployment) then
      select version_id into backup_version_id from private.file_backup_versions
      where organization_id = q.organization_id and file_role = role_name
        and source_id = p_document_id and revision = p_version + 1
        and sha256 = e.digest_after and path = p_path and size_bytes = p_size_bytes;
      if not found then
        -- A 4xx tells the API to discard the upload, but this signature already committed.
        raise sqlstate 'PT500' using message = 'file_backup_version_mismatch';
      end if;
    end if;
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

revoke all on function public.finalize_signature(uuid, uuid, integer, text, jsonb, bigint, uuid, uuid[])
  from public, anon, authenticated;
grant execute on function public.finalize_signature(uuid, uuid, integer, text, jsonb, bigint, uuid, uuid[])
  to service_role;
