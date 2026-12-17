create function public.publish_billing_invoice_pdf(
  p_organization_id uuid, p_stripe_invoice_id text, p_upload_id uuid, p_sha256 text, p_size_bytes bigint
) returns table (stored_path text, backup_version_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  candidate text := p_organization_id || '/' || p_stripe_invoice_id || '-' || p_upload_id || '.pdf';
  prior private.file_backup_versions;
begin
  if candidate is null or p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$'
     or p_size_bytes is null or p_size_bytes not between 1 and 5242880 then
    raise exception 'invalid_invoice_pdf' using errcode = '23514';
  end if;

  select i.pdf_path into stored_path from public.billing_invoices i
  where i.organization_id = p_organization_id and i.stripe_invoice_id = p_stripe_invoice_id
    and i.issued_at is not null
  for update;
  if not found then
    raise exception 'invoice_not_issued' using errcode = '23514';
  end if;

  if stored_path is null then
    update public.billing_invoices set pdf_path = candidate
    where stripe_invoice_id = p_stripe_invoice_id;
    stored_path := candidate;
    backup_version_id := private.register_file_backup(
      p_organization_id, 'invoice', p_stripe_invoice_id, 1, candidate,
      p_sha256, p_size_bytes, 'application/pdf'
    );
  elsif stored_path = candidate and exists (select from private.file_backup_deployment) then
    -- A delivery can replay a publication made before recording started. Only reconciliation
    -- may create an obligation for that file after checking the stored bytes.
    select * into prior from private.file_backup_versions
    where organization_id = p_organization_id and file_role = 'invoice'
      and source_id = p_stripe_invoice_id and revision = 1;
    if found then
      if prior.path <> candidate or prior.sha256 <> p_sha256 or prior.size_bytes <> p_size_bytes
         or prior.content_type <> 'application/pdf' then
        raise exception 'file_backup_version_mismatch';
      end if;
      backup_version_id := prior.version_id;
    end if;
  end if;
  return next;
end;
$$;

revoke all on function public.publish_billing_invoice_pdf from public, anon, authenticated;
grant execute on function public.publish_billing_invoice_pdf to service_role;
