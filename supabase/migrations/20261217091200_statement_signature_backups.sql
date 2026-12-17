create function private.statement_pdf_matches(p_object_id uuid, p_path text, p_size_bytes bigint)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select from storage.objects
    where id = p_object_id and bucket_id = 'work-accident-statements' and name = p_path
      and metadata ->> 'mimetype' = 'application/pdf' and metadata ->> 'size' = p_size_bytes::text
  );
$$;
revoke all on function private.statement_pdf_matches from public, anon, authenticated, service_role;

create function public.finalize_statement_signature(
  p_evidence jsonb, p_session_digest text, p_expected_statement jsonb, p_route text
) returns table (committed boolean, backup_version_id uuid, attested_backup_version_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  e public.work_accident_statement_signatures;
  prior public.work_accident_statement_signatures;
  accident public.work_accident_cases;
  s public.work_accident_statements;
  archived boolean;
  file_kind text;
  object_id uuid := (p_evidence ->> 'object_id')::uuid;
  size_bytes bigint := (p_evidence ->> 'size_bytes')::bigint;
  attested_id uuid := (p_evidence ->> 'attested_original_object_id')::uuid;
  attested_size bigint := (p_evidence ->> 'attested_original_size_bytes')::bigint;
  uploads_match boolean;
begin
  e := jsonb_populate_record(null::public.work_accident_statement_signatures, p_evidence);
  file_kind := case e.document when 'statement' then 'signed' else 'typed-copy' end;

  -- Archived-client deletion locks the client before disabling the evidence and case triggers.
  select archived_at is not null into archived from public.clients
  where id = e.client_id and organization_id = e.organization_id for share;
  lock table public.work_accident_statement_signatures in row exclusive mode;
  select * into accident from public.work_accident_cases
  where id = e.case_id and client_id = e.client_id and organization_id = e.organization_id for share;
  select * into s from public.work_accident_statements
  where id = e.statement_id and case_id = accident.id for update;

  uploads_match := private.statement_pdf_matches(object_id, e.storage_path, size_bytes)
    and (e.attested_original_path is null or private.statement_pdf_matches(
      attested_id, e.attested_original_path, attested_size
    ));

  -- A failed replay must never invite cleanup of either half of a committed filing.
  select * into prior from public.work_accident_statement_signatures
  where statement_id = e.statement_id and (
    storage_path in (e.storage_path, e.attested_original_path)
    or attested_original_path in (e.storage_path, e.attested_original_path)
  );
  if found then
    e.id := prior.id;
    e.created_at := prior.created_at;
    e.code_sent_at := prior.code_sent_at;
    e.code_verified_at := prior.code_verified_at;
    if e is distinct from prior or not uploads_match then
      raise sqlstate 'PT500' using message = 'statement_signature_mismatch';
    end if;
    backup_version_id := private.committed_signature_backup(
      e.organization_id, file_kind, e.statement_id, 1, e.storage_path, e.digest_after, size_bytes
    );
    if e.attested_original_path is not null then
      attested_backup_version_id := private.committed_signature_backup(
        e.organization_id, 'attested-original', e.statement_id, 1,
        e.attested_original_path, e.attested_original_digest, attested_size
      );
    end if;
    committed := true;
    return next;
    return;
  end if;

  -- Archived-client deletion can remove the evidence while the copier still needs the file.
  if exists (
    select from private.file_backup_versions
    where organization_id = e.organization_id and source_id = e.statement_id::text
      and file_role in ('signed', 'typed-copy', 'attested-original')
      and path in (e.storage_path, e.attested_original_path)
  ) then
    raise sqlstate 'PT500' using message = 'statement_signature_mismatch';
  end if;
  if archived then raise exception 'client_archived' using errcode = 'CLA01'; end if;
  if s.id is null or s.state::text is distinct from p_expected_statement ->> 'state' or exists (
    select from public.work_accident_statement_signatures
    where statement_id = s.id and document = e.document
  ) then
    raise exception 'statement_not_awaiting' using errcode = 'WAS03';
  end if;
  if accident.deleting_at is not null or accident.ending <> 'none' then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  if (e.party = 'declarant' and s.role <> 'medical_declaration'
      and (p_route = 'minor') is distinct from (coalesce(accident.route_override, accident.suggested_route) = 'minor'))
    or s is distinct from jsonb_populate_record(s, p_expected_statement) then
    raise exception 'statement_changed' using errcode = 'WAS09';
  end if;
  if not exists (
    select from public.signing_session_items
    where session_id = e.signing_session_id and statement_id = s.id
      and statement_party = e.party and statement_digest = p_session_digest
  ) then
    raise exception 'session_mismatch' using errcode = 'SIG09';
  end if;
  if e.digest_before is null or e.digest_before !~ '^[0-9a-f]{64}$'
    or e.digest_after is null or e.digest_after !~ '^[0-9a-f]{64}$'
    or num_nonnulls(e.attested_original_path, e.attested_original_digest,
      attested_id, attested_size) not in (0, 4) then
    raise exception 'invalid_statement_pdf' using errcode = '23514';
  end if;
  perform private.check_sheet_file_size(size_bytes);
  if e.attested_original_path is not null then
    perform private.check_sheet_file_size(attested_size);
  end if;
  if not uploads_match then
    raise exception 'statement_pdf_unavailable' using errcode = '23514';
  end if;

  insert into public.work_accident_statement_signatures (
    organization_id, client_id, case_id, statement_id, party, document, storage_path, printed_data,
    signer_account_id, signer_name, channel, address, signed_at, digest_before, digest_after,
    certificate_serial, client_ip, user_agent, signing_session_id, attested_original_path, attested_original_digest
  ) values (
    e.organization_id, e.client_id, e.case_id, e.statement_id, e.party, e.document, e.storage_path, e.printed_data,
    e.signer_account_id, e.signer_name, e.channel, e.address, e.signed_at, e.digest_before, e.digest_after,
    e.certificate_serial, e.client_ip, e.user_agent, e.signing_session_id, e.attested_original_path, e.attested_original_digest
  ) returning * into e;

  -- Each document has one immutable evidence row. Corrections require a new statement ID.
  backup_version_id := private.register_file_backup(
    e.organization_id, file_kind, e.statement_id::text, 1, e.storage_path, e.digest_after,
    size_bytes, 'application/pdf'
  );
  if e.attested_original_path is not null then
    attested_backup_version_id := private.register_file_backup(
      e.organization_id, 'attested-original', e.statement_id::text, 1,
      e.attested_original_path, e.attested_original_digest, attested_size, 'application/pdf'
    );
  end if;
  committed := true;
  return next;
end;
$$;

revoke insert on public.work_accident_statement_signatures from service_role;
revoke all on function public.finalize_statement_signature from public, anon, authenticated;
grant execute on function public.finalize_statement_signature to service_role;
