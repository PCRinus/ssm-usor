create function private.check_sheet_file_size(p_size_bytes bigint)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if p_size_bytes is null or p_size_bytes not between 1 and 9007199254740991 then
    raise exception 'invalid_signed_file_size' using errcode = '23514';
  end if;
end;
$$;
revoke all on function private.check_sheet_file_size(bigint) from public, anon, authenticated, service_role;

-- A retry can arrive after another writer advanced the PDF. Never register from a replay.
create function private.replayed_sheet_backup(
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
    and source_id = p_source_id and revision = p_revision and path = p_path;
  if not found then return null; end if;
  if stored.sha256 is distinct from p_digest or stored.size_bytes is distinct from p_size_bytes then
    raise exception 'file_backup_version_mismatch';
  end if;
  return stored.version_id;
end;
$$;

revoke all on function private.replayed_sheet_backup from public, anon, authenticated, service_role;

create function public.publish_signed_sheet(
  p_sheet_id uuid, p_version integer, p_path text, p_digest text, p_size_bytes bigint,
  p_rows_used smallint, p_previous_digest text default null,
  p_employee_id uuid default null, p_domain public.training_domain default null,
  p_sequence smallint default null, p_row_capacity smallint default null, p_form_version smallint default null
) returns table (committed boolean, sheet public.signed_sheets, backup_version_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  prefix text;
begin
  perform private.check_sheet_file_size(p_size_bytes);
  if p_version is null or p_version < 1 then
    raise exception 'invalid_sheet_version' using errcode = '23514';
  end if;
  if p_version = 1 then
    insert into public.signed_sheets (
      id, organization_id, client_id, employee_id, domain, sequence,
      storage_path, digest, row_capacity, rows_used, form_version
    )
    select p_sheet_id, e.organization_id, e.client_id, e.id, p_domain, p_sequence,
           p_path, p_digest, p_row_capacity, p_rows_used, p_form_version
    from public.employees e where e.id = p_employee_id
    on conflict do nothing returning * into sheet;
  else
    update public.signed_sheets
    set storage_path = p_path, digest = p_digest, version = p_version, rows_used = greatest(rows_used, p_rows_used)
    where id = p_sheet_id and version = p_version - 1 and digest = p_previous_digest
    returning * into sheet;
  end if;
  if not found then
    if p_version = 1 and not exists (select from public.employees where id = p_employee_id) then
      raise exception 'missing_sheet_employee' using errcode = '23503';
    end if;
    select * into sheet from public.signed_sheets where id = p_sheet_id;
    backup_version_id := private.replayed_sheet_backup(
      sheet.organization_id, 'signed-sheet', p_sheet_id, p_version, p_path, p_digest, p_size_bytes
    );
    committed := backup_version_id is not null or coalesce(
      sheet.version = p_version and sheet.storage_path = p_path and sheet.digest = p_digest, false
    );
    if not committed then sheet := null; end if;
    return next;
    return;
  end if;

  prefix := format('%s/signed-sheets/%s/%s/%s-%s/v%s-',
    sheet.organization_id, sheet.client_id, sheet.employee_id, sheet.domain, sheet.sequence, sheet.version);
  if not starts_with(p_path, prefix) or substr(p_path, length(prefix) + 1) !~ '^[0-9a-f]{8}\.pdf$' then
    raise exception 'invalid_signed_file_path' using errcode = '23514';
  end if;
  backup_version_id := private.register_signed_file_backup(
    sheet.organization_id, 'signed-sheet', sheet.id, sheet.version, sheet.storage_path, sheet.digest, p_size_bytes
  );
  committed := true;
  return next;
end;
$$;

create function public.publish_test_sheet(
  p_sheet_id uuid, p_version integer, p_path text, p_digest text, p_size_bytes bigint,
  p_previous_digest text default null, p_test_result_id uuid default null
) returns table (committed boolean, sheet public.test_sheets, backup_version_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  prefix text;
begin
  perform private.check_sheet_file_size(p_size_bytes);
  if p_version is null or p_version < 1 then
    raise exception 'invalid_sheet_version' using errcode = '23514';
  end if;
  if p_version = 1 then
    insert into public.test_sheets (
      id, organization_id, client_id, employee_id, test_result_id, storage_path, digest
    )
    select p_sheet_id, x.organization_id, x.client_id, x.employee_id, x.id, p_path, p_digest
    from public.test_results x where x.id = p_test_result_id
    on conflict do nothing returning * into sheet;
  else
    update public.test_sheets
    set storage_path = p_path, digest = p_digest, version = p_version
    where id = p_sheet_id and version = p_version - 1 and digest = p_previous_digest
    returning * into sheet;
  end if;
  if not found then
    if p_version = 1 and not exists (select from public.test_results where id = p_test_result_id) then
      raise exception 'missing_sheet_result' using errcode = '23503';
    end if;
    select * into sheet from public.test_sheets where id = p_sheet_id;
    backup_version_id := private.replayed_sheet_backup(
      sheet.organization_id, 'test-sheet', p_sheet_id, p_version, p_path, p_digest, p_size_bytes
    );
    committed := backup_version_id is not null or coalesce(
      sheet.version = p_version and sheet.storage_path = p_path and sheet.digest = p_digest, false
    );
    if not committed then sheet := null; end if;
    return next;
    return;
  end if;

  prefix := format('%s/test-sheets/%s/%s/%s/v%s-',
    sheet.organization_id, sheet.client_id, sheet.employee_id, sheet.test_result_id, sheet.version);
  if not starts_with(p_path, prefix) or substr(p_path, length(prefix) + 1) !~ '^[0-9a-f]{8}\.pdf$' then
    raise exception 'invalid_signed_file_path' using errcode = '23514';
  end if;
  backup_version_id := private.register_signed_file_backup(
    sheet.organization_id, 'test-sheet', sheet.id, sheet.version, sheet.storage_path, sheet.digest, p_size_bytes
  );
  committed := true;
  return next;
end;
$$;

drop function public.start_itm_report_signing(uuid, uuid, smallint, smallint, timestamptz, jsonb, text, text, jsonb);

create function public.start_itm_report_signing(
  p_organization_id uuid,
  p_started_by uuid,
  p_year smallint,
  p_half smallint,
  p_updated_at timestamptz,
  p_frozen jsonb,
  p_storage_path text,
  p_digest text,
  p_requests jsonb,
  p_signing_id uuid,
  p_size_bytes bigint
)
returns table (committed boolean, backup_version_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  report public.itm_reports;
  item jsonb;
  started public.itm_report_signings;
  live uuid;
begin
  perform private.check_sheet_file_size(p_size_bytes);
  if not exists (
    select 1 from public.organization_members m
    where m.user_id = p_started_by and m.organization_id = p_organization_id and m.role = 'owner'
  ) then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  if jsonb_typeof(p_requests) <> 'array' or jsonb_array_length(p_requests) = 0 then
    raise exception 'itm_report_no_signer' using errcode = 'ITM03';
  end if;

  if p_storage_path is distinct from format('%s/itm-reports/%s-%s/%s-v1.pdf',
      p_organization_id, p_year, p_half, p_signing_id) then
    raise exception 'invalid_signed_file_path' using errcode = '23514';
  end if;
  -- A retry must wait for the first start even when the semester has no report row to lock yet.
  perform pg_advisory_xact_lock(hashtextextended(
    format('itm_signing:%s:%s:%s', p_organization_id, p_year, p_half), 0
  ));
  select * into started from public.itm_report_signings s
  where s.id = p_signing_id and s.organization_id = p_organization_id
    and s.year = p_year and s.half = p_half and s.started_by = p_started_by;
  if found then
    backup_version_id := private.replayed_sheet_backup(
      p_organization_id, 'itm-report', started.id, 1, p_storage_path, p_digest, p_size_bytes
    );
    if (started.version = 1 and started.digest is distinct from p_digest)
       or (started.version > 1 and not exists (
         select from public.itm_report_signatures first_signature
         where first_signature.itm_report_signing_id = started.id and first_signature.digest_before = p_digest
           and not exists (select from public.itm_report_signatures earlier
                           where earlier.itm_report_signing_id = started.id and earlier.digest_after = p_digest)
       )) then
      raise exception 'invalid_signed_file_digest';
    end if;
    committed := true;
    return next;
    return;
  end if;

  select * into report from public.itm_reports r
  where r.organization_id = p_organization_id and r.year = p_year and r.half = p_half
  for update;
  if not found then
    if p_updated_at is not null then
      raise exception 'itm_report_changed' using errcode = 'ITM04';
    end if;
    insert into public.itm_reports (organization_id, year, half, created_by)
    values (p_organization_id, p_year, p_half, p_started_by)
    returning * into report;
  elsif report.updated_at is distinct from p_updated_at then
    raise exception 'itm_report_changed' using errcode = 'ITM04';
  end if;
  if report.sent_on is not null then
    raise exception 'itm_report_frozen' using errcode = 'ITM05';
  end if;
  select s.id into live
  from public.itm_report_signings s
  where s.itm_report_id = report.id and s.voided_at is null
  for update;
  if live is not null then
    if exists (
      select 1 from public.signature_requests q
      where q.itm_report_signing_id = live and q.state = 'pending'
    ) then
      raise exception 'itm_report_signing_started' using errcode = 'ITM06';
    end if;
    if (
      select count(*) from public.itm_report_signatures g where g.itm_report_signing_id = live
    ) = 2 then
      raise exception 'itm_report_signed' using errcode = 'ITM07';
    end if;
    -- Before the values are written: the report's own trigger would void it as changed.
    update public.itm_report_signings s
    set voided_at = now(), void_reason = 'restarted'
    where s.id = live;
  end if;

  update public.itm_reports r
  -- A restart freezes a new header, so the page dates it from the restart, not the first start.
  set frozen = p_frozen, frozen_at = case when live is null then coalesce(r.frozen_at, now()) else now() end
  where r.id = report.id;

  insert into public.itm_report_signings (
    id, organization_id, itm_report_id, year, half, round, storage_path, digest, started_by
  )
  values (
    p_signing_id, p_organization_id, report.id, report.year, report.half,
    coalesce((select max(s.round) from public.itm_report_signings s where s.itm_report_id = report.id), 0) + 1,
    p_storage_path, p_digest, p_started_by
  )
  returning * into started;

  for item in select value from jsonb_array_elements(p_requests) loop
    insert into public.signature_requests (
      organization_id, itm_report_signing_id, slot, signer_account_id, issued_by
    )
    values (
      p_organization_id, started.id, (item ->> 'slot')::public.signer_slot,
      (item ->> 'signer_account_id')::uuid, p_started_by
    );
  end loop;

  committed := true;
  backup_version_id := private.register_signed_file_backup(
    started.organization_id, 'itm-report', started.id, started.version, started.storage_path, started.digest, p_size_bytes
  );
  return next;
end;
$$;

revoke all on function public.publish_signed_sheet, public.publish_test_sheet, public.start_itm_report_signing
  from public, anon, authenticated;
grant execute on function public.publish_signed_sheet, public.publish_test_sheet, public.start_itm_report_signing
  to service_role;
