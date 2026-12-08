begin;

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

-- Every attempt writes a file of its own, so the file is what names a signature: a renewal given up
-- leaves its employee's signature behind, and the same text may be signed again later.
alter table public.agreement_signatures
  drop constraint agreement_signatures_employee_version_party_key,
  add constraint agreement_signatures_storage_path_key unique (storage_path);
create index agreement_signatures_employee_id_idx on public.agreement_signatures (employee_id);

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

-- A failed attempt can leave its file behind, so every attempt writes a file named for it; the
-- names before this one had no suffix.
create function public.is_work_accident_statement_file(p_prefix text, p_path text, p_kind text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select starts_with(p_path, p_prefix || '/')
    and substr(p_path, char_length(p_prefix) + 2) ~ ('^' || p_kind || '(-[0-9a-f]{8})?\.pdf$');
$$;

alter table public.work_accident_statements
  drop constraint work_accident_statements_signed_pdf_path_check,
  add constraint work_accident_statements_signed_pdf_path_check check (
    public.is_work_accident_statement_file(storage_prefix, signed_pdf_path, 'signed')
    or public.is_work_accident_statement_file(storage_prefix, signed_pdf_path, 'attested-original')
  ),
  drop constraint work_accident_statements_check13,
  add constraint work_accident_statements_typed_copy_path_check check (
    public.is_work_accident_statement_file(storage_prefix, typed_copy_path, 'typed-copy')
  );

-- What annex 14 asks that the worker record does not keep apart: the county of birth, the
-- domicile's parts, and the boxes the declarant marks as not applying to them.
alter table public.work_accident_statements
  add column declared_details jsonb not null default '{}'::jsonb
    constraint work_accident_statements_declared_details_object
    check (jsonb_typeof(declared_details) = 'object');
grant update (declared_details) on public.work_accident_statements to authenticated;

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

create or replace function public.check_work_accident_statement_signature()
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

commit;
