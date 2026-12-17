create table private.file_backup_snapshots (
  id uuid primary key,
  cutoff timestamptz not null,
  visibility pg_snapshot not null,
  unknown_buckets text[] not null,
  item_count bigint not null default 0
);

create table private.file_backup_snapshot_items (
  snapshot_id uuid references private.file_backup_snapshots on delete cascade,
  position bigint,
  primary key (snapshot_id, position),
  kind text not null check (kind in ('file', 'signature', 'history')),
  organization_id uuid not null,
  bucket text not null,
  file_role text not null,
  source_id text,
  revision integer,
  path text,
  sha256 text,
  size_bytes bigint,
  content_type text,
  signature_id uuid,
  digest_before text,
  version_prefix text,
  gap text
);

revoke all on private.file_backup_snapshots, private.file_backup_snapshot_items
  from public, anon, authenticated, service_role;

-- Refills and voids can supersede an unsigned PDF before any signature records its digest.
create or replace trigger audit_insert after insert on public.signed_sheets
  referencing new table as new_rows for each statement
  execute function audit.record_changes('id', 'domain', 'sequence', 'version', 'storage_path', 'digest');
create or replace trigger audit_update after update on public.signed_sheets
  referencing old table as old_rows new table as new_rows for each statement
  execute function audit.record_changes('id', 'domain', 'sequence', 'version', 'storage_path', 'digest');
create or replace trigger audit_delete after delete on public.signed_sheets
  referencing old table as old_rows for each statement
  execute function audit.record_changes('id', 'domain', 'sequence', 'version', 'storage_path', 'digest');

create or replace trigger audit_insert after insert on public.test_sheets
  referencing new table as new_rows for each statement
  execute function audit.record_changes('id', 'version', 'storage_path', 'digest');
create or replace trigger audit_update after update on public.test_sheets
  referencing old table as old_rows new table as new_rows for each statement
  execute function audit.record_changes('id', 'version', 'storage_path', 'digest');
create or replace trigger audit_delete after delete on public.test_sheets
  referencing old table as old_rows for each statement
  execute function audit.record_changes('id', 'version', 'storage_path', 'digest');

create function private.capture_file_backup_snapshot(p_id uuid)
returns uuid language plpgsql strict set search_path = '' as $$
declare
  captured bigint;
begin
  if not exists (select from private.file_backup_deployment for share) then return null; end if;
  if exists (select from private.file_backup_snapshots where id = p_id) then return p_id; end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'file_backup_snapshot_requires_read_committed';
  end if;

  -- At READ COMMITTED the cutoff, bucket classification and every source must share one statement.
  with run as (
    insert into private.file_backup_snapshots (id, cutoff, visibility, unknown_buckets)
    select p_id, statement_timestamp(), pg_current_snapshot(), array(
      select id from storage.buckets where id not in (
        'documents', 'client-files', 'billing-invoices', 'work-accident-statements',
        'document-templates', 'imports', 'import-copies'
      ) order by id
    )
    on conflict do nothing returning id
  ), sheets (organization_id, file_role, id, version, path, digest, prefix) as (
    select organization_id, 'signed-sheet', id, version, storage_path, digest,
      format('%s/signed-sheets/%s/%s/%s-%s/v', organization_id, client_id, employee_id, domain, sequence)
    from public.signed_sheets
    union all
    select organization_id, 'test-sheet', id, version, storage_path, digest,
      format('%s/test-sheets/%s/%s/%s/v', organization_id, client_id, employee_id, test_result_id)
    from public.test_sheets
    union all
    select organization_id, 'itm-report', id, version, storage_path, digest,
      format('%s/itm-reports/%s-%s/%s-v', organization_id, year, half, id)
    from public.itm_report_signings
  ), signatures (organization_id, file_role, sheet_id, signature_id, digest_before, digest_after) as (
    -- Voiding stamps the signatures and their row together. A correction can use another sheet.
    select e.organization_id, 'signed-sheet', r.sheet_id, e.id, e.digest_before, e.digest_after
    from public.training_signatures e
    cross join lateral (
      select case when count(distinct signed_sheet_id) = 1 then min(signed_sheet_id::text)::uuid end as sheet_id
      from public.signed_sheet_rows
      where training_record_id = e.training_record_id and client_id = e.client_id
        and voided_at is not distinct from e.voided_at and not printed_as_text
    ) r
    where e.method = 'electronic'
    union all
    select organization_id, 'test-sheet', test_sheet_id, id, digest_before, digest_after
    from public.test_sheet_signatures where method = 'electronic'
    union all
    select organization_id, 'itm-report', itm_report_signing_id, id, digest_before, digest_after
    from public.itm_report_signatures
  ), agreement_paths as (
    select organization_id, client_id, employee_id, storage_path, employer_signed_at from public.employee_signing_agreements
    union all
    select organization_id, client_id, employee_id, storage_path, employer_signed_at from public.employee_signing_agreement_versions
    union all
    select organization_id, client_id, employee_id, storage_path, null from public.employee_signing_agreement_renewals
  ), agreements as (
    select organization_id, client_id, employee_id, id, storage_path,
      case party when 'employee' then 1 when 'employer' then 2 end as revision, digest_after
    from public.agreement_signatures
    union all
    select organization_id, client_id, employee_id, null, storage_path,
      case when employer_signed_at is null then 1 else 2 end, null
    from agreement_paths a
    where a.storage_path is not null and not exists (
      select from public.agreement_signatures e where e.storage_path = a.storage_path
        and e.organization_id = a.organization_id and e.client_id = a.client_id and e.employee_id = a.employee_id
        and e.party = case when a.employer_signed_at is null then 'employee' else 'employer' end
    )
  ), revisions as (
    select r.organization_id, r.document_id, r.id, r.status, r.docx_path, r.pdf_path, r.docx_sha256, r.pdf_sha256,
      r.draft_save, r.draft_sha256, d.type_key = 'accident_dossier' as dossier,
      '^' || r.organization_id || '/' || d.client_id || '/' || d.id || '/' || r.revision || '-[0-9a-f]{32}\.' as base
    from public.document_revisions r
    left join public.client_documents d on d.id = r.document_id and d.organization_id = r.organization_id
  ), statements as (
    select s.organization_id, s.id, s.storage_prefix, s.signed_pdf_path, s.typed_copy_path, s.paper_original_path,
      s.signed_at, s.filed_at, s.paper_sha256, a.storage_path as original, a.digest_after as original_digest,
      t.storage_path as typed, t.digest_after as typed_digest,
      t.attested_original_path as attested, t.attested_original_digest as attested_digest
    from public.work_accident_statements s
    left join public.work_accident_statement_signatures a on a.statement_id = s.id and a.document = 'statement'
    left join public.work_accident_statement_signatures t on t.statement_id = s.id and t.document = 'typed_copy'
  ), files (organization_id, bucket, file_role, source_id, revision, path, sha256, size_bytes, content_type, valid) as (
    select organization_id, 'documents', file_role, id::text, version, path, digest, null::bigint, 'application/pdf',
      case when file_role = 'itm-report' and version = 1 then path = prefix || '1.pdf'
           else path ~ ('^' || prefix || version || '-[0-9a-f]{8}\.pdf$') end
    from sheets
    union all
    select organization_id, 'documents', 'signing-agreement', id::text, revision, storage_path, digest_after, null,
      'application/pdf', storage_path ~ format('^%s/signing-agreements/%s/%s/v%s-[0-9a-f]{8}\.pdf$',
        organization_id, client_id, employee_id, revision)
    from agreements
    union all
    select r.organization_id, 'documents', f.role, r.id::text, f.n, f.path, f.digest, null,
      case when f.word then 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
           else 'application/pdf' end,
      f.path ~ (r.base || case when f.word then 'docx$' else 'pdf$' end)
        and (r.docx_path is null) = r.dossier
    from revisions r
    cross join lateral (values
      ('draft-word', true, r.draft_save, r.docx_path, r.draft_sha256, r.status = 'draft' and not r.dossier),
      ('draft-pdf', false, r.draft_save, r.pdf_path, r.draft_sha256, r.status = 'draft' and r.dossier),
      ('issued-word', true, 1, r.docx_path, r.docx_sha256, r.status <> 'draft' and not r.dossier),
      ('issued-pdf', false, 1, r.pdf_path, r.pdf_sha256,
        r.status <> 'draft' and (r.dossier or r.pdf_path is not null or r.pdf_sha256 is not null))
    ) f(role, word, n, path, digest, expected)
    where f.expected is not false
    union all
    select c.organization_id, 'documents', 'signed-copy', c.revision_id::text, n.attachments,
      c.storage_path, c.sha256, null, 'application/pdf',
      r.status in ('issued','superseded') and c.storage_path ~ (r.base || 'signed\.pdf$')
    from public.document_signed_copies c
    left join public.document_signed_copy_counts n using (revision_id)
    left join revisions r on r.id = c.revision_id and r.organization_id = c.organization_id and r.document_id = c.document_id
    union all
    select organization_id, 'documents', 'evacuation-plan', id::text, version, pdf_path, pdf_sha256, null, 'application/pdf', true
    from public.client_evacuation_plans
    union all
    select organization_id, 'client-files', 'client-file', id::text, 1, storage_path, sha256, size_bytes, mime_type, true
    from public.client_files where ready_at is not null
    union all
    select organization_id, 'client-files', 'accident-evidence', id::text, 1, storage_path, sha256, size_bytes, mime_type, true
    from public.work_accident_evidence_files where ready_at is not null
    union all
    select organization_id, 'billing-invoices', 'invoice', stripe_invoice_id, 1, pdf_path, null, null, 'application/pdf',
      pdf_path ~ ('^' || organization_id || '/' || stripe_invoice_id || '-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$')
    from public.billing_invoices where issued_at is not null
    union all
    select s.organization_id, 'work-accident-statements', f.role, s.id::text, 1, f.path, f.digest, null,
      case when f.role <> 'paper-original' then 'application/pdf' end,
      f.consistent and case when f.role = 'paper-original'
        then f.path ~ ('^' || s.storage_prefix || '/paper-original-[0-9a-f]{32}$')
        else public.is_work_accident_statement_file(s.storage_prefix, f.path, f.role) end
    from statements s
    cross join lateral (values
      ('signed', s.original, s.original_digest,
        s.original is not null or s.signed_at is not null or s.signed_pdf_path is not null,
        s.signed_at is not null and s.signed_pdf_path = coalesce(s.attested, s.original)),
      ('typed-copy', s.typed, s.typed_digest,
        s.typed is not null or s.filed_at is not null or s.typed_copy_path is not null,
        s.filed_at is not null and s.typed_copy_path = s.typed),
      ('attested-original', s.attested, s.attested_digest,
        s.attested is not null or (s.filed_at is not null and s.signed_at is not null),
        s.signed_pdf_path = s.attested and s.original is not null),
      ('paper-original', s.paper_original_path, s.paper_sha256,
        s.paper_original_path is not null or s.paper_sha256 is not null
          or (s.filed_at is not null and s.signed_at is null), true)
    ) f(role, path, digest, expected, consistent)
    where f.expected
  ), items as (
    select 'file' as kind, organization_id, bucket, file_role, source_id, revision,
      case when valid then path end as path, sha256, size_bytes, content_type,
      null::uuid as signature_id, null::text as digest_before, null::text as version_prefix,
      case when source_id is null then 'missing_signature'
           when not private.is_backup_uuid(organization_id::text)
             or (file_role <> 'invoice' and not private.is_backup_uuid(source_id)) then 'invalid_identity'
           when revision is null or revision < 1 then 'missing_revision'
           when path is null then 'missing_reference'
           when valid is not true then 'invalid_reference'
           when file_role <> 'invoice' and (sha256 is null or sha256 !~ '^[0-9a-f]{64}$') then 'invalid_digest'
      end as gap
    from files
    union all
    select 'signature', e.organization_id, 'documents', e.file_role, e.sheet_id::text, null,
      null, e.digest_after, null, 'application/pdf', e.signature_id, e.digest_before, s.prefix,
      case when s.id is null then 'unresolved_sheet'
           when s.version < 2 then 'impossible_version'
           when e.digest_before !~ '^[0-9a-f]{64}$' or e.digest_after !~ '^[0-9a-f]{64}$' then 'invalid_digest' end
    from signatures e
    left join sheets s on s.id = e.sheet_id and s.organization_id = e.organization_id and s.file_role = e.file_role
    union all
    -- A row fill or void can advance a sheet without producing signature evidence.
    select 'history', s.organization_id, 'documents', s.file_role, s.id::text, h.n,
      case when h.path ~ ('^' || s.prefix || h.n || '-[0-9a-f]{8}\.pdf$') then h.path end,
      h.digest, null, 'application/pdf', null, null, s.prefix,
      case when h.path !~ ('^' || s.prefix || h.n || '-[0-9a-f]{8}\.pdf$') then 'invalid_reference'
           when h.digest is not null and (h.path is null or h.digest !~ '^[0-9a-f]{64}$') then 'invalid_digest' end
    from sheets s
    cross join lateral (
      select n, a.details -> 'storage_path' ->> 1 as path, a.details -> 'digest' ->> 1 as digest
      from generate_series(1, s.version - 1) n
      left join audit.events a on a.table_name = case s.file_role
          when 'signed-sheet' then 'signed_sheets' when 'test-sheet' then 'test_sheets' end
        and a.row_id = s.id and a.organization_id = s.organization_id and a.details -> 'version' ->> 1 = n::text
    ) h
  )
  insert into private.file_backup_snapshot_items (
    snapshot_id, position, kind, organization_id, bucket, file_role, source_id, revision, path, sha256,
    size_bytes, content_type, signature_id, digest_before, version_prefix, gap
  )
  select run.id, row_number() over (), items.* from run cross join items;

  get diagnostics captured = row_count;
  if captured > 0 then
    update private.file_backup_snapshots set item_count = captured where id = p_id;
  end if;
  return p_id;
end;
$$;

create function private.file_backup_snapshot_page(p_id uuid, p_after bigint, p_limit integer)
returns setof private.file_backup_snapshot_items language sql strict stable set search_path = '' as $$
  select * from private.file_backup_snapshot_items
  where snapshot_id = p_id and position > p_after and exists (select from private.file_backup_deployment)
  order by position limit greatest(0, least(p_limit, 1000));
$$;

revoke all on function private.capture_file_backup_snapshot, private.file_backup_snapshot_page
  from public, anon, authenticated, service_role;
