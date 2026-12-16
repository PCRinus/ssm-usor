-- Storage uploads cannot join a database transaction. Only publish the candidate PDF
-- if the evidence triggers also accept the signer and settle the request.
create function public.finalize_signature(
  p_request_id uuid,
  p_document_id uuid,
  p_version integer,
  p_path text,
  p_evidence jsonb,
  p_row_id uuid default null,
  p_noted_rows uuid[] default '{}'
) returns boolean
language plpgsql
set search_path = ''
as $$
declare
  q public.signature_requests;
  e public.training_signatures;
begin
  e := jsonb_populate_record(null::public.training_signatures, p_evidence);
  -- Editing an ITM report locks its round before voiding the requests.
  perform from public.itm_report_signings g
  join public.signature_requests r on r.itm_report_signing_id = g.id
  where r.id = p_request_id for update of g;
  select * into q from public.signature_requests where id = p_request_id for update;
  if not found or q.slot is distinct from e.slot then
    raise exception 'request_not_pending' using errcode = 'SIG08';
  end if;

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
    return true;
  end if;
  if q.state <> 'pending' then
    raise exception 'request_not_pending' using errcode = 'SIG08';
  end if;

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
      and version = p_version and digest = e.digest_before;
    if not found then return false; end if;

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
      and version = p_version and digest = e.digest_before;
    if not found then return false; end if;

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
      and version = p_version and digest = e.digest_before and voided_at is null;
    if not found then return false; end if;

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
  return true;
end;
$$;

revoke all on function public.finalize_signature(uuid, uuid, integer, text, jsonb, uuid, uuid[])
  from public, anon, authenticated;
grant execute on function public.finalize_signature(uuid, uuid, integer, text, jsonb, uuid, uuid[])
  to service_role;
