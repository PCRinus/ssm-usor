begin;

alter table public.employee_signing_agreements
  add column text_version smallint not null default 1 check (text_version in (1, 2));
alter table public.agreement_signatures
  add column text_version smallint not null default 1 check (text_version in (1, 2)),
  drop constraint agreement_signatures_employee_party_key,
  add constraint agreement_signatures_employee_version_party_key unique (employee_id, text_version, party);
grant update (text_version) on public.employee_signing_agreements to authenticated;

alter table public.work_accident_statement_signatures
  add column attested_original_path text,
  add column attested_original_digest text,
  add constraint work_accident_statement_signatures_attested_original check (
    (attested_original_path is null and attested_original_digest is null)
    or (party = 'commission_member' and attested_original_path is not null
      and attested_original_digest is not null and attested_original_digest ~ '^[0-9a-f]{64}$')
  );

alter table public.work_accident_statements
  drop constraint work_accident_statements_check11,
  add constraint work_accident_statements_signed_pdf_path_check check (signed_pdf_path in (storage_prefix || '/signed.pdf', storage_prefix || '/attested-original.pdf'));

create or replace function public.check_agreement_signature()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  agreement public.employee_signing_agreements;
  session public.signing_sessions;
begin
  select * into agreement from public.employee_signing_agreements a
  where a.employee_id = new.employee_id for update;
  if not found or agreement.organization_id <> new.organization_id or agreement.client_id <> new.client_id
    or agreement.state = 'withdrawn' or (
    not (new.party = 'employee' and new.text_version > agreement.text_version)
    and (agreement.state <> 'generated' or (
    case new.party
      when 'employee' then agreement.employee_signed_at is not null or new.text_version < agreement.text_version
      else new.text_version <> agreement.text_version or agreement.employee_signed_at is null
        or agreement.employer_signed_at is not null
        or not exists (
          select 1 from public.agreement_signatures s
          where s.employee_id = new.employee_id and s.party = 'employee'
            and s.text_version = new.text_version
        )
    end))
  ) then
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
begin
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
    'id_document_issued_on', 'missing_worker_fields', 'statement_text', 'id_photo_path'];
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
    if new.storage_path <> v_statement.storage_prefix || '/signed.pdf' then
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
    if new.storage_path <> v_statement.storage_prefix || '/typed-copy.pdf'
      or (v_statement.state = 'on_paper' and new.attested_original_path is not null)
      or (new.attested_original_path is not null
        and new.attested_original_path <> v_statement.storage_prefix || '/attested-original.pdf') then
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

create or replace function public.settle_work_accident_statement()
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

-- When an ID photo has served (ADR 050): the ITM approved the dossier; the case ended with no
-- dossier sent; 30 days after its statement was voided; or 30 days after a sent case ended
-- without an approval.
create or replace function public.work_accident_id_photos_due(p_now timestamptz default now())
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

commit;
