-- The art. 134 declaration has no prescribed form, so no commission member files it or certifies a
-- typed copy (ADR 050). One live declaration answers a case's medical certificate.
create unique index work_accident_statements_medical_declaration_key
  on public.work_accident_statements (case_id)
  where role = 'medical_declaration' and state <> 'voided';

create function private.check_work_accident_medical_declaration()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'medical_declaration' and not exists (
    select 1 from public.work_accident_cases a
    where a.id = new.case_id and a.start = 'medical_certificate'
  ) then
    raise exception 'work_accident_declaration_without_certificate' using errcode = 'WAS07';
  end if;
  return new;
end;
$$;

create trigger check_medical_declaration before insert or update of role on public.work_accident_statements
  for each row execute function private.check_work_accident_medical_declaration();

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

create or replace function private.keep_work_accident_statement_id_photo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_path text;
begin
  select s.id, s.id_photo_path into v_id, v_path
  from public.work_accident_statements s
  join public.work_accident_cases a on a.id = s.case_id
  join public.clients c on c.id = s.client_id
  where s.storage_prefix = regexp_replace(new.name, '/[^/]+$', '')
    and s.role <> 'medical_declaration'
    and s.state = 'requested' and s.id_photo_deleted_at is null
    and (s.id_document_type is null or s.id_document_type = 'ci')
    and a.ending = 'none' and a.deleting_at is null and a.itm_approval_received_on is null
    and c.archived_at is null
  for no key update of s for share of a, c;
  if not found then
    raise exception 'statement_not_awaiting' using errcode = 'WAS01';
  end if;
  if v_path is null then
    update public.work_accident_statements set id_photo_path = new.name where id = v_id;
  end if;
  return new;
end;
$$;
