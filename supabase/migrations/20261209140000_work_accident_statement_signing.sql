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

grant update (notified_at, notified_channel, correction_reported_at, correction_note,
  paper_received_at, page_count) on public.work_accident_statements to authenticated;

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
  -- The declarant signs the statement; the member signs its typed copy, which prints the line
  -- „Dată în fața mea/noastră” and „Conform cu originalul” (art. 123 g) and h)).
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
  constraint work_accident_statement_signatures_case
    foreign key (case_id, client_id, organization_id)
    references public.work_accident_cases (id, client_id, organization_id) on delete restrict,
  constraint work_accident_statement_signatures_statement
    foreign key (statement_id, case_id) references public.work_accident_statements (id, case_id) on delete restrict,
  constraint work_accident_statement_signatures_party_document
    check ((party = 'declarant') = (document = 'statement')),
  constraint work_accident_statement_signatures_statement_document_key unique (statement_id, document)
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
    if new.storage_path <> v_statement.storage_prefix || '/signed.pdf' then
      raise invalid_parameter_value;
    end if;
  else
    if v_statement.state not in ('signed', 'on_paper')
      or not public.is_work_accident_commission_member(new.case_id, new.signer_account_id) then
      raise exception 'statement_not_awaiting' using errcode = 'WAS03';
    end if;
    if new.storage_path <> v_statement.storage_prefix || '/typed-copy.pdf' then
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
    set state = 'signed', signed_at = new.signed_at, signed_pdf_path = new.storage_path
    where s.id = new.statement_id;
  else
    update public.work_accident_statements s
    set state = 'in_dossier', filed_at = new.signed_at, filed_by = new.signer_account_id,
      typed_copy_path = new.storage_path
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
-- dossier sent; 30 days after its statement was voided; or 30 days after the case ended while the
-- statement was still requested, which is a statement abandoned.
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
      or (s.state = 'requested' and a.ending <> 'none' and a.closed_at <= p_now - interval '30 days')
    )
  order by s.id;
$$;

revoke all on function public.work_accident_id_photos_due(timestamptz) from public, anon, authenticated;
grant execute on function public.work_accident_id_photos_due(timestamptz) to service_role;
