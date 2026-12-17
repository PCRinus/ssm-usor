-- A replay must match the byte count even when there is no backup ledger entry.
alter table public.agreement_signatures
  add column size_bytes bigint check (size_bytes between 1 and 9007199254740991);

create function public.finalize_agreement_signature(p_evidence jsonb, p_size_bytes bigint)
returns table (committed boolean, backup_version_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  e public.agreement_signatures;
  prior public.agreement_signatures;
  agreement public.employee_signing_agreements;
  revision_number integer;
begin
  e := jsonb_populate_record(null::public.agreement_signatures, p_evidence);
  e.size_bytes := p_size_bytes;
  revision_number := case e.party when 'employee' then 1 when 'employer' then 2 end;

  -- Serialize retries with the evidence trigger, including two first signatures racing
  -- before a member has recorded the agreement.
  if e.party = 'employee' and not exists (
    select from public.employee_signing_agreements where employee_id = e.employee_id
  ) and not exists (
    select from public.agreement_signatures where storage_path = e.storage_path
  ) then
    insert into public.employee_signing_agreements (employee_id, client_id, organization_id, state)
    values (e.employee_id, e.client_id, e.organization_id, 'generated')
    on conflict (employee_id) do nothing;
  end if;
  select * into agreement from public.employee_signing_agreements
  where employee_id = e.employee_id for update;

  select * into prior from public.agreement_signatures where storage_path = e.storage_path;
  if found then
    -- The database assigns these fields. A 4xx on a committed path would invite deletion.
    e.id := prior.id;
    e.created_at := prior.created_at;
    e.code_sent_at := prior.code_sent_at;
    e.code_verified_at := prior.code_verified_at;
    if e is distinct from prior then
      raise sqlstate 'PT500' using message = 'agreement_signature_mismatch';
    end if;
    if exists (select from private.file_backup_deployment) then
      select version_id into backup_version_id from private.file_backup_versions
      where organization_id = prior.organization_id and file_role = 'signing-agreement'
        and source_id = prior.id::text and revision = revision_number
        and path = prior.storage_path and sha256 = prior.digest_after
        and size_bytes = prior.size_bytes and content_type = 'application/pdf';
      if not found then
        raise sqlstate 'PT500' using message = 'file_backup_version_mismatch';
      end if;
    end if;
    committed := true;
    return next;
    return;
  end if;

  if e.storage_path is null or revision_number is null or e.storage_path !~ format(
    '^%s/signing-agreements/%s/%s/v%s-[0-9a-f]{8}\.pdf$',
    e.organization_id, e.client_id, e.employee_id, revision_number
  ) then
    raise exception 'invalid_signed_file_path' using errcode = '23514';
  end if;
  if e.size_bytes is null or e.size_bytes not between 1 and 9007199254740991 then
    raise exception 'invalid_signed_file_size' using errcode = '23514';
  end if;
  if e.digest_before !~ '^[0-9a-f]{64}$' or e.digest_after !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_signed_file_digest' using errcode = '23514';
  end if;
  if exists (
    select from public.agreement_signatures
    where signing_session_id = e.signing_session_id and employee_id = e.employee_id
  ) then
    raise exception 'agreement_not_awaiting' using errcode = 'SIG10';
  end if;

  -- Filling the date changes digest_before. Compare the employee's original to the
  -- session snapshot under the lock in case a different renewal now awaits signing.
  if e.party = 'employer' and not exists (
    select from public.signing_session_items i
    join public.agreement_signatures s on s.employee_id = i.agreement_employee_id
      and s.party = 'employee' and s.digest_after = i.agreement_digest
    where i.session_id = e.signing_session_id and i.agreement_employee_id = e.employee_id
      and s.storage_path = coalesce((
        select storage_path from public.employee_signing_agreement_renewals
        where employee_id = e.employee_id
      ), agreement.storage_path)
  ) then
    raise exception 'agreement_not_awaiting' using errcode = 'SIG10';
  end if;

  insert into public.agreement_signatures (
    organization_id, client_id, employee_id, party, text_version, signer_account_id, signer_name,
    channel, address, signed_at, digest_before, digest_after, certificate_serial, client_ip,
    user_agent, signing_session_id, storage_path, size_bytes
  ) values (
    e.organization_id, e.client_id, e.employee_id, e.party, e.text_version, e.signer_account_id,
    e.signer_name, e.channel, e.address, e.signed_at, e.digest_before, e.digest_after,
    e.certificate_serial, e.client_ip, e.user_agent, e.signing_session_id, e.storage_path, e.size_bytes
  ) returning * into e;

  backup_version_id := private.register_file_backup(
    e.organization_id, 'signing-agreement', e.id::text, revision_number,
    e.storage_path, e.digest_after, e.size_bytes, 'application/pdf'
  );
  committed := true;
  return next;
end;
$$;

revoke insert on public.agreement_signatures from service_role;
revoke all on function public.finalize_agreement_signature from public, anon, authenticated;
grant execute on function public.finalize_agreement_signature to service_role;
