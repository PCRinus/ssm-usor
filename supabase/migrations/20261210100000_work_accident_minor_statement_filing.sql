alter table public.work_accident_statements
  add column form text
    constraint work_accident_statements_form_valid check (form in ('commission', 'minor'));

-- Backfill runs on existing non-prod/prod rows, including closed cases and archived clients.
alter table public.work_accident_statements disable trigger protect_statement;
alter table public.work_accident_statements disable trigger archived_client;
alter table public.work_accident_statements disable trigger audit_update;
update public.work_accident_statements
set form = 'commission'
where signed_at is not null and role <> 'medical_declaration';
alter table public.work_accident_statements enable trigger audit_update;
alter table public.work_accident_statements enable trigger archived_client;
alter table public.work_accident_statements enable trigger protect_statement;

alter table public.signing_session_items
  drop constraint signing_session_items_statement_party_valid,
  add constraint signing_session_items_statement_party_valid
    check (statement_party in ('declarant', 'commission_member', 'statement_taker'));

alter table public.work_accident_statement_signatures
  drop constraint work_accident_statement_signatures_party_valid,
  add constraint work_accident_statement_signatures_party_valid
    check (party in ('declarant', 'commission_member', 'statement_taker')),
  drop constraint work_accident_statement_signatures_attested_original,
  add constraint work_accident_statement_signatures_attested_original check (
    (attested_original_path is null and attested_original_digest is null)
    or (party in ('commission_member', 'statement_taker') and attested_original_path is not null
      and attested_original_digest is not null and attested_original_digest ~ '^[0-9a-f]{64}$')
  );

create function public.can_file_work_accident_statement(p_statement_id uuid, p_user_id uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1
    from public.work_accident_statements s
    join public.work_accident_cases a on a.id = s.case_id
    where s.id = p_statement_id
      and (
        (coalesce(a.route_override, a.suggested_route) = 'minor'
          and s.requested_by = p_user_id
          and exists (
            select 1 from public.organization_members m
            where m.user_id = p_user_id and m.organization_id = a.organization_id
          ))
        or (coalesce(a.route_override, a.suggested_route) <> 'minor'
          and public.is_work_accident_commission_member(a.id, p_user_id))
      )
  );
$$;
revoke all on function public.can_file_work_accident_statement(uuid, uuid) from public, anon;
grant execute on function public.can_file_work_accident_statement(uuid, uuid) to authenticated, service_role;

create or replace function public.check_work_accident_statement_signature()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_statement public.work_accident_statements;
  v_case public.work_accident_cases;
  v_session public.signing_sessions;
  v_agreement public.employee_signing_agreements;
  v_case_form text;
  v_expected_party text;
begin
  select * into v_statement from public.work_accident_statements s
    where s.id = new.statement_id and s.case_id = new.case_id for update;
  if not found or v_statement.organization_id <> new.organization_id or v_statement.client_id <> new.client_id then
    raise exception 'statement_not_awaiting' using errcode = 'WAS03';
  end if;
  select * into v_case from public.work_accident_cases a
    where a.id = new.case_id for share;
  if not found then
    raise exception 'statement_not_awaiting' using errcode = 'WAS03';
  end if;
  v_case_form := case when coalesce(v_case.route_override, v_case.suggested_route) = 'minor'
    then 'minor' else 'commission' end;
  v_expected_party := case when v_case_form = 'minor'
    then 'statement_taker' else 'commission_member' end;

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
      or not public.can_file_work_accident_statement(v_statement.id, new.signer_account_id) then
      raise exception 'statement_not_awaiting' using errcode = 'WAS03';
    end if;
    if v_statement.state = 'signed' and v_statement.form is distinct from v_case_form then
      raise exception 'statement_form_outdated' using errcode = 'WAS08';
    end if;
    if new.party <> v_expected_party then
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

create or replace function public.settle_work_accident_statement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form text;
begin
  if new.party = 'declarant' then
    select case when coalesce(a.route_override, a.suggested_route) = 'minor'
      then 'minor' else 'commission' end
    into v_form
    from public.work_accident_cases a
    where a.id = new.case_id;

    update public.work_accident_statements s
    set state = 'signed', signed_at = new.signed_at, signed_pdf_path = new.storage_path,
      form = case when s.role = 'medical_declaration' then null else v_form end,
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

create or replace function public.protect_work_accident_statement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_case public.work_accident_cases;
  v_agreement_state text;
  v_signature_write boolean := pg_trigger_depth() > 1 and (select auth.uid()) is null;
  v_signing_columns text[] := array['signed_at', 'signed_pdf_path', 'typed_copy_path',
    'signature_evidence_path', 'filed_by', 'filed_at', 'form'];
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
        new.signature_evidence_path, new.filed_by, new.filed_at, new.form) > 0 then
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
      or not public.can_file_work_accident_statement(new.id, new.filed_by) then
      raise exception 'work_accident_statement_immutable' using errcode = 'WAS01';
    end if;
    if old.state = 'signed' and old.role <> 'medical_declaration'
      and old.form is distinct from (
        case when coalesce(v_case.route_override, v_case.suggested_route) = 'minor'
          then 'minor' else 'commission' end
      ) then
      raise exception 'statement_form_outdated' using errcode = 'WAS08';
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

drop policy read_work_accident_statement_objects on storage.objects;
create policy read_work_accident_statement_objects on storage.objects for select to authenticated
  using (bucket_id = 'work-accident-statements' and exists (
    select 1 from public.work_accident_statements s
    where s.storage_prefix = regexp_replace(name, '/[^/]+$', '')
      and (
        (s.organization_id = (select public.current_organization_id())
          and storage.filename(name) <> 'id-photo')
        or (s.organization_id = (select public.current_organization_id())
          and public.can_file_work_accident_statement(s.id, (select auth.uid())))
        or (s.employee_id in (
          select p.employee_id from public.client_participants p
          where p.user_id = (select auth.uid()) and p.revoked_at is null
        )
          and s.state = 'in_dossier' and name = s.signed_pdf_path)
      )
  ));
