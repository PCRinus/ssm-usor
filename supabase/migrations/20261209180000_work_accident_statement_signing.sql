alter table public.work_accident_statements
  add column notified_at timestamptz,
  add column notified_channel text
    constraint work_accident_statements_notified_channel_valid check (notified_channel in ('email', 'sms')),
  add column correction_reported_at timestamptz,
  add column correction_note text
    constraint work_accident_statements_correction_note_length
      check (char_length(btrim(correction_note)) between 1 and 2000),
  add column paper_received_at timestamptz,
  add column page_count smallint
    constraint work_accident_statements_page_count_range check (page_count between 1 and 99),
  add constraint work_accident_statements_notified_together
    check ((notified_at is null) = (notified_channel is null)),
  add constraint work_accident_statements_correction_together
    check ((correction_reported_at is null) = (correction_note is null)),
  add constraint work_accident_statements_paper_received
    check ((paper_received_at is null) = (paper_original_path is null));

-- What annex 14 asks that the worker record does not keep apart: the county of birth, the
-- domicile's parts, and the boxes the declarant marks as not applying to them.
alter table public.work_accident_statements
  add column declared_details jsonb not null default '{}'::jsonb
    constraint work_accident_statements_declared_details_object
    check (jsonb_typeof(declared_details) = 'object');

grant update (notified_at, notified_channel, correction_reported_at, correction_note,
  paper_received_at, page_count, declared_details) on public.work_accident_statements to authenticated;

-- A failed attempt can leave its file behind, so every attempt writes a file named for it.
create function public.is_work_accident_statement_file(p_prefix text, p_path text, p_kind text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select starts_with(p_path, p_prefix || '/')
    and substr(p_path, char_length(p_prefix) + 2) ~ ('^' || p_kind || '-[0-9a-f]{8}\.pdf$');
$$;

alter table public.work_accident_statements
  drop constraint work_accident_statements_check11,
  add constraint work_accident_statements_signed_pdf_path_check check (
    public.is_work_accident_statement_file(storage_prefix, signed_pdf_path, 'signed')
    or public.is_work_accident_statement_file(storage_prefix, signed_pdf_path, 'attested-original')
  ),
  drop constraint work_accident_statements_check13,
  add constraint work_accident_statements_typed_copy_path_check check (
    public.is_work_accident_statement_file(storage_prefix, typed_copy_path, 'typed-copy')
  );

alter table public.signing_session_items
  add column statement_id uuid references public.work_accident_statements (id) on delete cascade,
  add column statement_party text
    constraint signing_session_items_statement_party_valid
      check (statement_party in ('declarant', 'commission_member')),
  add column statement_digest text
    constraint signing_session_items_statement_digest_format check (statement_digest ~ '^[0-9a-f]{64}$'),
  drop constraint signing_session_items_one_kind,
  add constraint signing_session_items_one_kind check (
    num_nonnulls(request_id, agreement_employee_id, statement_id) = 1
    and (agreement_employee_id is null) = (agreement_party is null)
    and (statement_id is null) = (statement_party is null)
    and (statement_id is null) = (statement_digest is null)
  ),
  add constraint signing_session_items_session_statement_key unique (session_id, statement_id);

create index signing_session_items_statement_id_idx on public.signing_session_items (statement_id);

create table public.work_accident_statement_signatures (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  case_id uuid not null,
  statement_id uuid not null,
  party text not null
    constraint work_accident_statement_signatures_party_valid check (party in ('declarant', 'commission_member')),
  -- The declarant signs the statement; the member signs the typed copy „Conform cu originalul”
  -- (art. 123 h)) and, on the evidence of the same row, the original's „Dată în fața mea/noastră”.
  document text not null
    constraint work_accident_statement_signatures_document_valid check (document in ('statement', 'typed_copy')),
  storage_path text not null,
  printed_data jsonb not null
    constraint work_accident_statement_signatures_printed_data_object check (jsonb_typeof(printed_data) = 'object'),
  signer_account_id uuid not null references auth.users (id) on delete restrict,
  signer_name text not null
    constraint work_accident_statement_signatures_signer_name_length
      check (char_length(btrim(signer_name)) between 1 and 160),
  channel text not null
    constraint work_accident_statement_signatures_channel_valid check (channel in ('email', 'sms')),
  address text not null,
  code_sent_at timestamptz not null,
  code_verified_at timestamptz not null,
  signed_at timestamptz not null default now(),
  digest_before text not null,
  digest_after text not null,
  certificate_serial text not null,
  client_ip inet,
  user_agent text,
  signing_session_id uuid not null references public.signing_sessions (id) on delete restrict,
  created_at timestamptz not null default now(),
  attested_original_path text,
  attested_original_digest text,
  constraint work_accident_statement_signatures_case
    foreign key (case_id, client_id, organization_id)
    references public.work_accident_cases (id, client_id, organization_id) on delete restrict,
  constraint work_accident_statement_signatures_statement
    foreign key (statement_id, case_id) references public.work_accident_statements (id, case_id) on delete restrict,
  constraint work_accident_statement_signatures_party_document
    check ((party = 'declarant') = (document = 'statement')),
  constraint work_accident_statement_signatures_statement_document_key unique (statement_id, document),
  constraint work_accident_statement_signatures_attested_original check (
    (attested_original_path is null and attested_original_digest is null)
    or (party = 'commission_member' and attested_original_path is not null
      and attested_original_digest is not null and attested_original_digest ~ '^[0-9a-f]{64}$')
  )
);

create index work_accident_statement_signatures_organization_idx
  on public.work_accident_statement_signatures (organization_id);
create index work_accident_statement_signatures_case_idx on public.work_accident_statement_signatures (case_id);
create index work_accident_statement_signatures_client_idx on public.work_accident_statement_signatures (client_id);
create index work_accident_statement_signatures_signer_idx
  on public.work_accident_statement_signatures (signer_account_id);
create index work_accident_statement_signatures_session_idx
  on public.work_accident_statement_signatures (signing_session_id);

comment on table public.work_accident_statement_signatures is
  'The evidence of an electronic signature on an accident statement or its typed copy (ADR 050). Written once.';

create function public.check_work_accident_statement_signature()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_statement public.work_accident_statements;
  v_session public.signing_sessions;
  v_agreement public.employee_signing_agreements;
begin
  select * into v_statement from public.work_accident_statements s
    where s.id = new.statement_id and s.case_id = new.case_id for update;
  if not found or v_statement.organization_id <> new.organization_id or v_statement.client_id <> new.client_id then
    raise exception 'statement_not_awaiting' using errcode = 'WAS03';
  end if;
  if new.party = 'declarant' then
    if v_statement.state <> 'requested' or v_statement.employee_id is null
      or not exists (
        select 1 from public.client_participants p
        where p.client_id = new.client_id and p.user_id = new.signer_account_id
          and p.employee_id = v_statement.employee_id and p.revoked_at is null
      ) then
      raise exception 'statement_not_awaiting' using errcode = 'WAS03';
    end if;
    select * into v_agreement from public.employee_signing_agreements a
    where a.employee_id = v_statement.employee_id for share;
    if v_agreement.state = 'withdrawn' then
      raise exception 'agreement_withdrawn' using errcode = 'SIG05';
    end if;
    if not found or v_agreement.text_version < 2
      or v_agreement.state not in ('signed_electronically', 'signed_on_paper', 'in_contract') then
      raise exception 'statement_agreement_required' using errcode = 'WAS06';
    end if;
    if not public.is_work_accident_statement_file(v_statement.storage_prefix, new.storage_path, 'signed') then
      raise invalid_parameter_value;
    end if;
  else
    if v_statement.state not in ('signed', 'on_paper')
      or v_statement.role = 'medical_declaration'
      or not public.is_work_accident_commission_member(new.case_id, new.signer_account_id) then
      raise exception 'statement_not_awaiting' using errcode = 'WAS03';
    end if;
    if (v_statement.state = 'on_paper' and v_statement.paper_original_path is null)
      or (v_statement.state = 'signed' and new.attested_original_path is null) then
      raise exception 'statement_not_awaiting' using errcode = 'WAS03';
    end if;
    if not public.is_work_accident_statement_file(v_statement.storage_prefix, new.storage_path, 'typed-copy')
      or (v_statement.state = 'on_paper' and new.attested_original_path is not null)
      or (new.attested_original_path is not null
        and not public.is_work_accident_statement_file(v_statement.storage_prefix,
          new.attested_original_path, 'attested-original')) then
      raise invalid_parameter_value;
    end if;
  end if;

  select * into v_session from public.signing_sessions s where s.id = new.signing_session_id;
  if not found
    or v_session.account_id <> new.signer_account_id
    or v_session.verified_at is null
    or v_session.channel <> new.channel
    or v_session.address <> new.address
    or v_session.place <> (array['app', 'portal'])[(new.party = 'declarant')::int + 1]
    or not exists (
      select 1 from public.signing_session_items i
      where i.session_id = v_session.id and i.statement_id = new.statement_id
        and i.statement_party = new.party
    )
  then
    raise exception 'session_mismatch' using errcode = 'SIG09';
  end if;
  new.code_sent_at := v_session.code_sent_at;
  new.code_verified_at := v_session.verified_at;
  return new;
end;
$$;

create trigger work_accident_statement_signatures_check
  before insert on public.work_accident_statement_signatures
  for each row execute function public.check_work_accident_statement_signature();

create function public.settle_work_accident_statement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.party = 'declarant' then
    update public.work_accident_statements s
    set state = 'signed', signed_at = new.signed_at, signed_pdf_path = new.storage_path,
      page_count = coalesce((new.printed_data #>> '{statement,pageCount}')::smallint, s.page_count)
    where s.id = new.statement_id;
  else
    update public.work_accident_statements s
    set state = 'in_dossier', filed_at = new.signed_at, filed_by = new.signer_account_id,
      typed_copy_path = new.storage_path,
      signed_pdf_path = coalesce(new.attested_original_path, s.signed_pdf_path)
    where s.id = new.statement_id;
  end if;
  return null;
end;
$$;

create trigger work_accident_statement_signatures_settle
  after insert on public.work_accident_statement_signatures
  for each row execute function public.settle_work_accident_statement();

create trigger work_accident_statement_signatures_written_once
  before update or delete on public.work_accident_statement_signatures
  for each row execute function public.protect_agreement_signature();
create trigger work_accident_statement_signatures_never_truncated
  before truncate on public.work_accident_statement_signatures
  for each statement execute function public.protect_agreement_signature();
create trigger work_accident_statement_signatures_archived_client
  before insert on public.work_accident_statement_signatures
  for each row execute function public.protect_rows_of_archived_client();

create trigger audit_insert after insert on public.work_accident_statement_signatures
  referencing new table as new_rows for each statement execute function audit.record_changes('id');
create trigger audit_update after update on public.work_accident_statement_signatures
  referencing old table as old_rows new table as new_rows for each statement execute function audit.record_changes('id');
create trigger audit_delete after delete on public.work_accident_statement_signatures
  referencing old table as old_rows for each statement execute function audit.record_changes('id');

revoke all on function public.check_work_accident_statement_signature(),
  public.settle_work_accident_statement() from public, anon, authenticated;

alter table public.work_accident_statement_signatures enable row level security;
revoke all on table public.work_accident_statement_signatures from anon, authenticated;
grant select on table public.work_accident_statement_signatures to authenticated;
grant all on table public.work_accident_statement_signatures to service_role;

create policy members_read on public.work_accident_statement_signatures for select to authenticated
  using (organization_id = (select public.current_organization_id()));

-- When an ID photo has served (ADR 050): the ITM approved the dossier; the case ended with no
-- dossier sent; 30 days after its statement was voided; or 30 days after a sent case ended
-- without an approval.
create function public.work_accident_id_photos_due(p_now timestamptz default now())
returns table (statement_id uuid, id_photo_path text)
language sql
stable
set search_path = ''
as $$
  select s.id, s.id_photo_path
  from public.work_accident_statements s
  join public.work_accident_cases a on a.id = s.case_id
  where s.id_photo_path is not null
    and (
      a.itm_approval_received_on is not null
      or (a.ending <> 'none' and not exists (
        select 1 from public.work_accident_sendings x
        where x.case_id = a.id and x.step in ('dossier_to_itm', 'dossier_rework')
      ))
      or s.voided_at <= p_now - interval '30 days'
      or (a.ending <> 'none' and a.closed_at <= p_now - interval '30 days')
    )
  order by s.id;
$$;

revoke all on function public.work_accident_id_photos_due(timestamptz) from public, anon, authenticated;
grant execute on function public.work_accident_id_photos_due(timestamptz) to service_role;

-- Deleting a case removes its files before its rows, and the evidence of a signed statement is
-- never deleted, so a case that holds any is refused before anything is removed.
create function public.keep_case_with_signed_statements()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.work_accident_statement_signatures s where s.case_id = new.id
  ) then
    raise exception 'work_accident_statements_signed' using errcode = 'WAS05';
  end if;
  return new;
end;
$$;

create trigger work_accident_cases_keep_signed_statements
  before update of deleting_at on public.work_accident_cases
  for each row when (new.deleting_at is not null and old.deleting_at is null)
  execute function public.keep_case_with_signed_statements();

revoke all on function public.keep_case_with_signed_statements() from public, anon, authenticated;

-- Removes the statements' signature evidence too, before the participants whose signing sessions it
-- names.
create or replace function public.delete_archived_client(p_organization_id uuid, p_client_id uuid)
returns table (bucket text, path text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client public.clients;
  v_imports uuid[];
  v_documents uuid[];
  v_buckets text[];
  v_paths text[];
begin
  select c.* into v_client
  from public.clients c
  where c.id = p_client_id and c.organization_id = p_organization_id
  for update;
  if not found then
    raise exception 'No such client.' using errcode = 'P0002';
  end if;
  if v_client.archived_at is null then
    raise exception 'Only an archived client is deleted.' using errcode = 'CLA02';
  end if;

  -- The client's legal name and CUI name the company, not a person, and nothing else will once
  -- its row is gone.
  insert into audit.events (action, table_name, row_id, organization_id, details, actor_id, impersonating_user_id, source)
  select 'client_deleted', 'clients', v_client.id, v_client.organization_id,
    jsonb_build_object('legal_name', v_client.legal_name, 'cui', v_client.cui),
    a.actor_id, a.impersonating_user_id, a.source
  from audit.current_actor() as a;
  perform set_config('audit.suppressed', 'delete_archived_client', true);

  select coalesce(array_agg(i.id), '{}') into v_imports
  from public.imports i where i.client_id = p_client_id;
  select coalesce(array_agg(d.id), '{}') into v_documents
  from public.client_documents d where d.client_id = p_client_id;

  select coalesce(array_agg(recorded.bucket), '{}'), coalesce(array_agg(recorded.path), '{}')
  into v_buckets, v_paths
  from (
    select 'documents' as bucket, p as path
    from (
      select r.docx_path from public.document_revisions r where r.document_id = any (v_documents)
      union all select r.pdf_path from public.document_revisions r where r.document_id = any (v_documents)
      union all select s.storage_path from public.document_signed_copies s where s.document_id = any (v_documents)
      union all select s.storage_path from public.signed_sheets s where s.client_id = p_client_id
      union all select s.storage_path from public.test_sheets s where s.client_id = p_client_id
      union all select a.storage_path from public.employee_signing_agreements a where a.client_id = p_client_id
      union all select a.storage_path from public.agreement_signatures a where a.client_id = p_client_id
    ) as rows (p)
    where p is not null
    union all
    select 'client-files', f.storage_path from public.client_files f where f.client_id = p_client_id
    union all
    select 'client-files', f.storage_path from public.work_accident_evidence_files f where f.client_id = p_client_id
    union all
    select 'work-accident-statements', v.p
    from public.work_accident_statements s
    cross join lateral (values (s.id_photo_path), (s.signed_pdf_path), (s.signature_evidence_path),
      (s.typed_copy_path), (s.paper_original_path)) as v (p)
    where s.client_id = p_client_id and v.p is not null
    union all
    select 'imports', v.p
    from public.import_files f
    cross join lateral (values (f.storage_path), (f.text_path), (f.derived_path)) as v (p)
    where f.import_id = any (v_imports) and v.p is not null
  ) as recorded;

  -- The evidence of a signature, a finished test and a sheet is never deleted otherwise. The
  -- triggers are disabled inside this transaction only, and the foreign keys still refuse a row
  -- this function forgot.
  alter table public.training_signatures disable trigger training_signatures_written_once;
  alter table public.agreement_signatures disable trigger agreement_signatures_written_once;
  alter table public.work_accident_statement_signatures disable trigger work_accident_statement_signatures_written_once;
  alter table public.test_sheet_signatures disable trigger test_sheet_signatures_written_once;
  alter table public.test_sheets disable trigger test_sheets_kept;
  alter table public.test_attempts disable trigger test_attempts_frozen;
  alter table public.test_attempt_keys disable trigger test_attempt_keys_frozen;
  alter table public.test_results disable trigger test_results_protect_from_attempt;
  alter table public.employee_signing_agreements disable trigger employee_signing_agreements_retain_recorded;

  alter table public.work_accident_cases disable trigger work_accident_cases_protect_state;
  alter table public.work_accident_cases disable trigger work_accident_cases_remove_document_rows;
  alter table public.work_accident_evidence_files disable trigger work_accident_evidence_verify_state;
  alter table public.work_accident_evidence_files disable trigger touch_open_case;
  alter table public.work_accident_sending_files disable trigger touch_open_case;
  alter table public.work_accident_statements disable trigger protect_statement;

  delete from public.training_signatures where client_id = p_client_id;
  delete from public.test_sheet_signatures where client_id = p_client_id;
  delete from public.agreement_signatures where client_id = p_client_id;
  delete from public.work_accident_statement_signatures where client_id = p_client_id;
  delete from public.signed_sheet_rows where client_id = p_client_id;
  delete from public.signed_sheets where client_id = p_client_id;
  delete from public.signature_requests where client_id = p_client_id;
  delete from public.test_sheets where client_id = p_client_id;
  delete from public.test_results where client_id = p_client_id;
  delete from public.test_attempts where client_id = p_client_id;
  delete from public.training_records where client_id = p_client_id;
  delete from public.trainings where client_id = p_client_id;
  delete from public.participant_invitations where client_id = p_client_id;
  delete from public.client_participants where client_id = p_client_id;
  delete from public.employee_signing_agreements where client_id = p_client_id;

  delete from public.service_contract_sends where document_id = any (v_documents);
  delete from public.document_signed_copies where document_id = any (v_documents);
  delete from public.document_revisions where document_id = any (v_documents);
  delete from public.client_documents where client_id = p_client_id;
  delete from public.document_generations where client_id = p_client_id;
  delete from public.regeneration_job_items where client_id = p_client_id;

  delete from public.work_accident_sending_files where client_id = p_client_id;
  delete from public.work_accident_evidence_files where client_id = p_client_id;
  delete from public.work_accident_cases where client_id = p_client_id;

  delete from public.risk_zones where client_id = p_client_id;
  delete from public.prevention_measures where client_id = p_client_id;
  delete from public.risk_factors where client_id = p_client_id;
  delete from public.risk_evaluations where client_id = p_client_id;
  delete from public.job_position_equipment where client_id = p_client_id;
  delete from public.job_position_instructions where client_id = p_client_id;

  -- Client files first: deleting an import file would clear a page file's link to it, which
  -- client_files_import_page_of_file refuses.
  delete from public.client_files where client_id = p_client_id;
  delete from public.import_files where import_id = any (v_imports);
  delete from public.imports where id = any (v_imports);

  delete from public.client_responsible_persons where client_id = p_client_id;
  update public.clients set legal_representative_employee_id = null where id = p_client_id;
  delete from public.employees where client_id = p_client_id;
  delete from public.fire_buildings where client_id = p_client_id;
  delete from public.fire_equipment where client_id = p_client_id;
  delete from public.fire_installations where client_id = p_client_id;
  delete from public.fire_maintenance_items where client_id = p_client_id;
  delete from public.fire_substances where client_id = p_client_id;
  delete from public.client_fire_safety where client_id = p_client_id;
  delete from public.job_positions where client_id = p_client_id;
  delete from public.client_workplaces where client_id = p_client_id;
  delete from public.client_owner_notes where client_id = p_client_id;
  delete from public.service_contracts where client_id = p_client_id;
  delete from public.clients where id = p_client_id;

  alter table public.training_signatures enable trigger training_signatures_written_once;
  alter table public.agreement_signatures enable trigger agreement_signatures_written_once;
  alter table public.work_accident_statement_signatures enable trigger work_accident_statement_signatures_written_once;
  alter table public.test_sheet_signatures enable trigger test_sheet_signatures_written_once;
  alter table public.test_sheets enable trigger test_sheets_kept;
  alter table public.test_attempts enable trigger test_attempts_frozen;
  alter table public.test_attempt_keys enable trigger test_attempt_keys_frozen;
  alter table public.test_results enable trigger test_results_protect_from_attempt;
  alter table public.employee_signing_agreements enable trigger employee_signing_agreements_retain_recorded;

  alter table public.work_accident_cases enable trigger work_accident_cases_protect_state;
  alter table public.work_accident_cases enable trigger work_accident_cases_remove_document_rows;
  alter table public.work_accident_evidence_files enable trigger work_accident_evidence_verify_state;
  alter table public.work_accident_evidence_files enable trigger touch_open_case;
  alter table public.work_accident_sending_files enable trigger touch_open_case;
  -- Pending foreign-key events prevent reenabling the statement trigger.
  set constraints public.client_documents_work_accident_statement immediate;
  alter table public.work_accident_statements enable trigger protect_statement;

  perform set_config('audit.suppressed', '', true);

  -- A signed sheet and a test sheet leave every earlier version in place, which no row names.
  -- Older evidence is under its kind rather than its organization.
  return query
  select o.bucket_id::text, o.name::text
  from storage.objects o
  where (o.bucket_id = 'documents' and (
      o.name like p_organization_id::text || '/' || p_client_id::text || '/%'
      or o.name like p_organization_id::text || '/signed-sheets/' || p_client_id::text || '/%'
      or o.name like p_organization_id::text || '/test-sheets/' || p_client_id::text || '/%'
      or o.name like p_organization_id::text || '/signing-agreements/' || p_client_id::text || '/%'
      or o.name like 'signed-sheets/' || p_client_id::text || '/%'
      or o.name like 'test-sheets/' || p_client_id::text || '/%'
      or o.name like 'signing-agreements/' || p_client_id::text || '/%'
    ))
    or (o.bucket_id = 'client-files' and o.name like p_organization_id::text || '/' || p_client_id::text || '/%')
    or (o.bucket_id = 'work-accident-statements'
      and starts_with(o.name, p_organization_id::text || '/' || p_client_id::text || '/work-accidents/'))
    or (o.bucket_id = 'imports' and split_part(o.name, '/', 1) = p_organization_id::text
      and split_part(o.name, '/', 2) = any (v_imports::text[]))
    or (o.bucket_id, o.name) in (select * from unnest(v_buckets, v_paths))
  order by 1, 2;
end;
$$;

alter table public.employee_signing_agreements
  add column text_version smallint not null default 1 check (text_version in (1, 2));

-- Every attempt writes a file of its own, so the file is what names a signature: a renewal given up
-- leaves its employee's signature behind, and the same text may be signed again later.
alter table public.agreement_signatures
  add column text_version smallint not null default 1 check (text_version in (1, 2)),
  drop constraint agreement_signatures_employee_party_key,
  add constraint agreement_signatures_storage_path_key unique (storage_path);
create index agreement_signatures_employee_id_idx on public.agreement_signatures (employee_id);
grant update (text_version) on public.employee_signing_agreements to authenticated;

-- A settled agreement stays in force, untouched, while a newer text waits for both signatures; the
-- newer text is its own record until the employer countersigns it, and what it replaces is kept.
create table public.employee_signing_agreement_renewals (
  employee_id uuid primary key
    references public.employee_signing_agreements (employee_id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  client_id uuid not null references public.clients (id) on delete restrict,
  text_version smallint not null check (text_version = 2),
  storage_path text not null check (char_length(storage_path) between 1 and 1024),
  employee_signed_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint employee_signing_agreement_renewals_client_in_organization
    foreign key (client_id, organization_id) references public.clients (id, organization_id) on delete restrict,
  constraint employee_signing_agreement_renewals_employee_of_client
    foreign key (employee_id, client_id) references public.employees (id, client_id) on delete cascade
);

create index employee_signing_agreement_renewals_client_id_idx
  on public.employee_signing_agreement_renewals (client_id);
create index employee_signing_agreement_renewals_organization_id_idx
  on public.employee_signing_agreement_renewals (organization_id);

comment on table public.employee_signing_agreement_renewals is
  'A newer text of an employee''s settled signing agreement, signed by the employee and awaiting the employer (ADR 050). Secret key writes.';

create table public.employee_signing_agreement_versions (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  client_id uuid not null references public.clients (id) on delete restrict,
  text_version smallint not null check (text_version in (1, 2)),
  state text not null check (state in ('signed_electronically', 'signed_on_paper', 'in_contract')),
  generated_at timestamptz not null,
  signed_at timestamptz,
  marked_by uuid references auth.users (id) on delete set null,
  client_file_id uuid,
  storage_path text,
  employee_signed_at timestamptz,
  employer_signed_at timestamptz,
  superseded_at timestamptz not null default now(),
  constraint employee_signing_agreement_versions_client_in_organization
    foreign key (client_id, organization_id) references public.clients (id, organization_id) on delete restrict,
  constraint employee_signing_agreement_versions_employee_of_client
    foreign key (employee_id, client_id) references public.employees (id, client_id) on delete cascade,
  constraint employee_signing_agreement_versions_scan_of_client
    foreign key (client_file_id, client_id) references public.client_files (id, client_id)
    on delete set null (client_file_id)
);

create index employee_signing_agreement_versions_employee_id_idx
  on public.employee_signing_agreement_versions (employee_id);
create index employee_signing_agreement_versions_client_id_idx
  on public.employee_signing_agreement_versions (client_id);
create index employee_signing_agreement_versions_organization_id_idx
  on public.employee_signing_agreement_versions (organization_id);
create index employee_signing_agreement_versions_client_file_id_idx
  on public.employee_signing_agreement_versions (client_file_id) where client_file_id is not null;

comment on table public.employee_signing_agreement_versions is
  'A signing agreement a newer text replaced once both parties signed it, as it stood then (ADR 050). Secret key writes.';

create trigger employee_signing_agreement_renewals_protect_archived_client
  before insert or update or delete on public.employee_signing_agreement_renewals
  for each row execute function public.protect_rows_of_archived_client();
create trigger employee_signing_agreement_versions_protect_archived_client
  before insert or update or delete on public.employee_signing_agreement_versions
  for each row execute function public.protect_rows_of_archived_client();

create trigger audit_insert after insert on public.employee_signing_agreement_renewals
  referencing new table as new_rows for each statement execute function audit.record_changes('employee_id', 'text_version');
create trigger audit_update after update on public.employee_signing_agreement_renewals
  referencing old table as old_rows new table as new_rows for each statement execute function audit.record_changes('employee_id', 'text_version');
create trigger audit_delete after delete on public.employee_signing_agreement_renewals
  referencing old table as old_rows for each statement execute function audit.record_changes('employee_id', 'text_version');
create trigger audit_insert after insert on public.employee_signing_agreement_versions
  referencing new table as new_rows for each statement execute function audit.record_changes('id', 'state', 'text_version');
create trigger audit_update after update on public.employee_signing_agreement_versions
  referencing old table as old_rows new table as new_rows for each statement execute function audit.record_changes('id', 'state', 'text_version');
create trigger audit_delete after delete on public.employee_signing_agreement_versions
  referencing old table as old_rows for each statement execute function audit.record_changes('id', 'state', 'text_version');

alter table public.employee_signing_agreement_renewals enable row level security;
alter table public.employee_signing_agreement_versions enable row level security;
revoke all on table public.employee_signing_agreement_renewals from anon, authenticated;
revoke all on table public.employee_signing_agreement_versions from anon, authenticated;
grant select on table public.employee_signing_agreement_renewals to authenticated;
grant select on table public.employee_signing_agreement_versions to authenticated;
grant all on table public.employee_signing_agreement_renewals to service_role;
grant all on table public.employee_signing_agreement_versions to service_role;

create policy "members read their agreement renewals"
  on public.employee_signing_agreement_renewals for select to authenticated
  using (organization_id = (select public.current_organization_id()));
create policy "members read their replaced agreements"
  on public.employee_signing_agreement_versions for select to authenticated
  using (organization_id = (select public.current_organization_id()));

create or replace function public.check_agreement_signature()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  agreement public.employee_signing_agreements;
  renewal public.employee_signing_agreement_renewals;
  session public.signing_sessions;
begin
  select * into agreement from public.employee_signing_agreements a
  where a.employee_id = new.employee_id for update;
  if not found or agreement.organization_id <> new.organization_id or agreement.client_id <> new.client_id
    or agreement.state = 'withdrawn' then
    raise exception 'agreement_not_awaiting' using errcode = 'SIG10';
  end if;
  select * into renewal from public.employee_signing_agreement_renewals r
  where r.employee_id = new.employee_id;

  if agreement.state in ('signed_electronically', 'signed_on_paper', 'in_contract')
    and new.text_version > agreement.text_version then
    if (case new.party
      when 'employee' then renewal.employee_id is not null
      else renewal.employee_id is null or renewal.text_version <> new.text_version
        or not exists (
          select 1 from public.agreement_signatures s
          where s.employee_id = new.employee_id and s.party = 'employee'
            and s.storage_path = renewal.storage_path
        )
    end) then
      raise exception 'agreement_not_awaiting' using errcode = 'SIG10';
    end if;
  elsif agreement.state <> 'generated' or (
    case new.party
      when 'employee' then agreement.employee_signed_at is not null
        or new.text_version < agreement.text_version
      else new.text_version <> agreement.text_version or agreement.employee_signed_at is null
        or agreement.employer_signed_at is not null
        or not exists (
          select 1 from public.agreement_signatures s
          where s.employee_id = new.employee_id and s.party = 'employee'
            and s.storage_path = agreement.storage_path
        )
    end) then
    raise exception 'agreement_not_awaiting' using errcode = 'SIG10';
  end if;

  if not exists (
    select 1 from public.client_participants p
    where p.client_id = new.client_id
      and p.user_id = new.signer_account_id
      and p.revoked_at is null
      and case new.party
        when 'employee' then p.employee_id = new.employee_id
        else p.kind = 'client_administrator'
      end
  ) then
    raise exception 'agreement_signer_not_party' using errcode = 'SIG10';
  end if;

  select * into session from public.signing_sessions s where s.id = new.signing_session_id;
  if not found
    or session.account_id <> new.signer_account_id
    or session.verified_at is null
    or session.channel <> new.channel
    or session.address <> new.address
    or not exists (
      select 1 from public.signing_session_items i
      where i.session_id = session.id
        and i.agreement_employee_id = new.employee_id
        and i.agreement_party = new.party
    )
  then
    raise exception 'session_mismatch' using errcode = 'SIG09';
  end if;
  new.code_sent_at := session.code_sent_at;
  new.code_verified_at := session.verified_at;
  return new;
end;
$$;

create or replace function public.settle_signing_agreement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  agreement public.employee_signing_agreements;
  renewal public.employee_signing_agreement_renewals;
begin
  select * into agreement from public.employee_signing_agreements a
  where a.employee_id = new.employee_id;
  if agreement.state in ('signed_electronically', 'signed_on_paper', 'in_contract')
    and new.text_version > agreement.text_version then
    if new.party = 'employee' then
      insert into public.employee_signing_agreement_renewals
        (employee_id, organization_id, client_id, text_version, storage_path, employee_signed_at)
      values (new.employee_id, new.organization_id, new.client_id, new.text_version, new.storage_path,
        new.signed_at);
      return null;
    end if;
    delete from public.employee_signing_agreement_renewals r
    where r.employee_id = new.employee_id
    returning * into renewal;
    insert into public.employee_signing_agreement_versions
      (employee_id, organization_id, client_id, text_version, state, generated_at, signed_at, marked_by,
        client_file_id, storage_path, employee_signed_at, employer_signed_at)
    values (agreement.employee_id, agreement.organization_id, agreement.client_id, agreement.text_version,
      agreement.state, agreement.generated_at, agreement.signed_at, agreement.marked_by,
      agreement.client_file_id, agreement.storage_path, agreement.employee_signed_at,
      agreement.employer_signed_at);
    update public.employee_signing_agreements a
    set state = 'signed_electronically', text_version = new.text_version, storage_path = new.storage_path,
      generated_at = renewal.employee_signed_at, employee_signed_at = renewal.employee_signed_at,
      employer_signed_at = new.signed_at, signed_at = new.signed_at, client_file_id = null, marked_by = null
    where a.employee_id = new.employee_id;
    return null;
  end if;

  if new.party = 'employee' then
    update public.employee_signing_agreements a
    set storage_path = new.storage_path, employee_signed_at = new.signed_at,
      state = 'generated', text_version = new.text_version, employer_signed_at = null,
      signed_at = null, client_file_id = null, marked_by = null,
      generated_at = case when new.text_version > a.text_version then new.signed_at else a.generated_at end
    where a.employee_id = new.employee_id;
  else
    update public.employee_signing_agreements a
    set storage_path = new.storage_path, employer_signed_at = new.signed_at,
      state = 'signed_electronically', signed_at = new.signed_at
    where a.employee_id = new.employee_id;
  end if;
  return null;
end;
$$;

-- A renewal waits on the agreement it would replace: once that is withdrawn, handed out again or
-- recorded on the newer text another way, the renewal has nothing left to replace.
create function public.drop_superseded_agreement_renewal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.employee_signing_agreement_renewals r
  where r.employee_id = new.employee_id
    and (new.state not in ('signed_electronically', 'signed_on_paper', 'in_contract')
      or r.text_version <= new.text_version);
  return null;
end;
$$;

create trigger employee_signing_agreements_drop_superseded_renewal
  after update of state, text_version on public.employee_signing_agreements
  for each row execute function public.drop_superseded_agreement_renewal();

revoke all on function public.drop_superseded_agreement_renewal() from public, anon, authenticated;

create or replace function public.protect_work_accident_statement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_case public.work_accident_cases;
  v_agreement_state text;
  v_signature_write boolean := pg_trigger_depth() > 1 and (select auth.uid()) is null;
  v_signing_columns text[] := array['signed_at', 'signed_pdf_path', 'typed_copy_path',
    'signature_evidence_path', 'filed_by', 'filed_at'];
  v_before jsonb;
  v_after jsonb;
  v_draft_columns text[] := array['storage_prefix', 'parent_one_first_name', 'parent_two_first_name',
    'id_document_type', 'id_document_series', 'id_document_number', 'id_document_issuer',
    'id_document_issued_on', 'missing_worker_fields', 'declared_details', 'statement_text',
    'id_photo_path'];
  v_actor_columns text[] := array['requested_by', 'filed_by', 'voided_by'];
  v_changes text[] := array['storage_prefix'];
begin
  select * into v_case from public.work_accident_cases
    where id = coalesce(new.case_id, old.case_id) for share;
  if not found and tg_op = 'DELETE' then return old; end if;
  if tg_op = 'UPDATE' then
    v_before := to_jsonb(old);
    v_after := to_jsonb(new);
    if (select auth.uid()) is not null
      and old.organization_id is distinct from public.current_organization_id()
      and v_before - v_draft_columns is distinct from v_after - v_draft_columns
    then
      raise insufficient_privilege;
    end if;
    if new.id_photo_deleted_at is not null and old.id_photo_deleted_at is null
      and new.id_photo_path is null then
      v_changes := v_changes || array['id_photo_path', 'id_photo_deleted_at'];
    end if;
    -- Account deletion clears actor references through the foreign keys, including on closed cases.
    if pg_trigger_depth() > 1 and (select auth.uid()) is null
      and v_before - (v_changes || v_actor_columns) = v_after - (v_changes || v_actor_columns)
      and (new.requested_by is null or new.requested_by = old.requested_by)
      and (new.filed_by is null or new.filed_by = old.filed_by)
      and (new.voided_by is null or new.voided_by = old.voided_by) then
      return new;
    end if;
    if v_case.deleting_at is null and v_before - v_changes = v_after - v_changes
      and new.id_photo_deleted_at is distinct from old.id_photo_deleted_at then
      return new;
    end if;
  end if;

  if v_case.ending <> 'none' or v_case.deleting_at is not null then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;

  if tg_op = 'INSERT' then
    if (select auth.uid()) is not null and new.requested_by is distinct from (select auth.uid()) then
      raise insufficient_privilege;
    end if;
    if new.state not in ('requested', 'on_paper') then
      raise exception 'work_accident_statement_immutable' using errcode = 'WAS01';
    end if;
    if num_nonnulls(new.signed_at, new.signed_pdf_path, new.typed_copy_path,
        new.signature_evidence_path, new.filed_by, new.filed_at) > 0 then
      raise exception 'work_accident_statement_immutable' using errcode = 'WAS01';
    end if;
    if new.state = 'requested' then
      select a.state into v_agreement_state
      from public.employee_signing_agreements a where a.employee_id = new.employee_id for share;
      if v_agreement_state = 'withdrawn' then
        raise exception 'agreement_withdrawn' using errcode = 'SIG05';
      end if;
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if old.state <> 'requested' then
      raise exception 'work_accident_statement_immutable' using errcode = 'WAS01';
    end if;
    if exists (
      select 1 from storage.objects o where o.bucket_id = 'work-accident-statements'
        and starts_with(o.name, old.storage_prefix || '/')
    ) then
      raise exception 'work_accident_storage_not_empty' using errcode = 'WAS02';
    end if;
    return old;
  end if;

  if not v_signature_write and
    (new.state = 'signed' and old.state <> 'signed'
      or new.state = 'in_dossier' and old.state <> 'in_dossier'
      or exists (select 1 from unnest(v_signing_columns) as keys(k) where v_before->k is distinct from v_after->k)) then
    raise exception 'work_accident_statement_immutable' using errcode = 'WAS01';
  end if;

  if new.state = 'voided' and old.state <> 'voided' then
    if new.voided_by is null or (auth.uid() is not null and new.voided_by <> auth.uid()) then
      raise exception 'work_accident_statement_immutable' using errcode = 'WAS01';
    end if;
    v_changes := v_changes || array['state', 'voided_by', 'voided_at', 'void_reason'];
  elsif new.state = 'in_dossier' and old.state in ('signed', 'on_paper') then
    if new.filed_by is null or (auth.uid() is not null and new.filed_by <> auth.uid())
      or not public.is_work_accident_commission_member(new.case_id, new.filed_by) then
      raise exception 'work_accident_statement_immutable' using errcode = 'WAS01';
    end if;
    v_changes := v_changes || array['state', 'filed_by', 'filed_at', 'typed_copy_path', 'signed_pdf_path'];
  elsif (old.state in ('requested', 'on_paper') and new.state = old.state)
    or (old.state = 'requested' and new.state in ('signed', 'on_paper')) then
    return new;
  end if;

  if v_before - v_changes is distinct from v_after - v_changes then
    raise exception 'work_accident_statement_immutable' using errcode = 'WAS01';
  end if;
  return new;
end;
$$;

create or replace function private.can_upload_work_accident_statement_object(p_name text)
returns boolean language sql security definer set search_path = '' as $$
  select exists (
    select 1 from public.work_accident_statements s
    join public.work_accident_cases a on a.id = s.case_id
    join public.clients c on c.id = s.client_id
    where s.storage_prefix = regexp_replace(p_name, '/[^/]+$', '')
      and a.ending = 'none' and a.deleting_at is null and c.archived_at is null
      and s.organization_id = (select public.current_organization_id())
      and s.state = 'on_paper'
      and storage.filename(p_name) = 'paper-original'
    for share of s, a, c
  );
$$;

create unique index work_accident_statements_open_employee_key
  on public.work_accident_statements (case_id, employee_id) where state = 'requested';

create function public.void_work_accident_statement(
  p_client_id uuid,
  p_case_id uuid,
  p_statement_id uuid,
  p_expected_state public.work_accident_statement_state,
  p_reason text,
  p_request_again boolean
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_statement public.work_accident_statements;
  v_replacement uuid;
begin
  update public.work_accident_statements s
  set state = 'voided', voided_at = now(), voided_by = (select auth.uid()), void_reason = p_reason
  where s.id = p_statement_id and s.case_id = p_case_id and s.client_id = p_client_id
    and s.state = p_expected_state and s.state <> 'voided'
  returning * into v_statement;
  if not found then
    raise exception 'statement_not_awaiting' using errcode = 'WAS03';
  end if;
  if p_request_again then
    if v_statement.employee_id is null or v_statement.role = 'medical_declaration' then
      raise exception 'statement_not_awaiting' using errcode = 'WAS03';
    end if;
    insert into public.work_accident_statements
      (organization_id, client_id, case_id, employee_id, victim_id, role)
    values (v_statement.organization_id, v_statement.client_id, v_statement.case_id,
      v_statement.employee_id, v_statement.victim_id, v_statement.role)
    returning id into v_replacement;
  end if;
  return v_replacement;
end;
$$;

revoke all on function public.void_work_accident_statement(
  uuid, uuid, uuid, public.work_accident_statement_state, text, boolean
) from public, anon;
grant execute on function public.void_work_accident_statement(
  uuid, uuid, uuid, public.work_accident_statement_state, text, boolean
) to authenticated;
