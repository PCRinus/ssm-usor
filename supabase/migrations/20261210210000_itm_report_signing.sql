-- Signing the semi-annual ITM report (ADR 051, step 6): the organization's own signature request,
-- the two slots and their evidence.
--
-- The new slots are added in this transaction, and a value added to an enum cannot be used before
-- its transaction commits. What is checked when this file runs (constraints, index predicates, SQL
-- functions, the view) therefore compares the slot as text; PL/pgSQL bodies are checked only when
-- they run, later, and name the values as they are.

alter type public.signer_slot add value if not exists 'legal_representative';
alter type public.signer_slot add value if not exists 'head_of_service';

alter table public.itm_reports
  add constraint itm_reports_id_semester_key unique (id, organization_id, year, half);

-- One round of signing: the PDF as it was fixed when the owner started it. A change to the report
-- voids the round with its requests and the signatures given; the next start is a new round.
create table public.itm_report_signings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  itm_report_id uuid not null,
  year smallint not null,
  half smallint not null,
  round integer not null,
  storage_path text not null unique,
  digest text not null,
  version integer not null default 1,
  certified_at timestamptz,
  voided_at timestamptz,
  void_reason text,
  started_by uuid references auth.users (id) on delete set null,
  started_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The semester is kept here as well, so a signer who may not read the report reads it here.
  constraint itm_report_signings_of_report
    foreign key (itm_report_id, organization_id, year, half)
    references public.itm_reports (id, organization_id, year, half) on delete restrict,
  constraint itm_report_signings_id_organization_key unique (id, organization_id),
  constraint itm_report_signings_report_round_key unique (itm_report_id, round),
  constraint itm_report_signings_round_positive check (round >= 1),
  constraint itm_report_signings_version_positive check (version >= 1),
  constraint itm_report_signings_digest_format check (digest ~ '^[0-9a-f]{64}$'),
  constraint itm_report_signings_storage_path_length check (char_length(storage_path) between 1 and 1024),
  constraint itm_report_signings_path_of_semester check (
    starts_with(storage_path, organization_id::text || '/itm-reports/' || year || '-' || half || '/')
  ),
  constraint itm_report_signings_void_whole check ((voided_at is null) = (void_reason is null)),
  constraint itm_report_signings_void_reason_valid check (void_reason in ('report_changed'))
);

create unique index itm_report_signings_live_key
  on public.itm_report_signings (itm_report_id) where voided_at is null;
create index itm_report_signings_organization_id_idx on public.itm_report_signings (organization_id);
create index itm_report_signings_started_by_idx on public.itm_report_signings (started_by);

create trigger itm_report_signings_set_updated_at
  before update on public.itm_report_signings
  for each row execute function public.set_updated_at();

-- A live round takes each signature as a new version of its file, and certifies once; it is voided
-- once, and nothing else about it changes. The starter's account may go.
create function public.protect_itm_report_signing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
    and (new.id, new.organization_id, new.itm_report_id, new.year, new.half, new.round, new.started_at, new.created_at)
      is not distinct from
      (old.id, old.organization_id, old.itm_report_id, old.year, old.half, old.round, old.started_at, old.created_at)
    and (new.started_by is not distinct from old.started_by or new.started_by is null)
  then
    if old.voided_at is null and new.voided_at is null
      and new.version = old.version + 1
      and (old.certified_at is null or new.certified_at = old.certified_at)
    then
      return new;
    end if;
    if (new.storage_path, new.digest, new.version, new.certified_at, new.voided_at, new.void_reason)
        is not distinct from
        (old.storage_path, old.digest, old.version, old.certified_at, old.voided_at, old.void_reason)
      or (
        old.voided_at is null and new.voided_at is not null
        and (new.storage_path, new.digest, new.version, new.certified_at)
          is not distinct from (old.storage_path, old.digest, old.version, old.certified_at)
      )
    then
      return new;
    end if;
  end if;
  raise exception 'itm_report_signing_kept' using errcode = 'ITM01';
end;
$$;

create trigger itm_report_signings_kept
  before update or delete on public.itm_report_signings
  for each row execute function public.protect_itm_report_signing();

create trigger itm_report_signings_never_truncated
  before truncate on public.itm_report_signings
  for each statement execute function public.protect_itm_report_signing();

-- The request's client becomes optional: the report's requests belong to the organization.
alter table public.signature_requests
  alter column client_id drop not null,
  add column itm_report_signing_id uuid;

alter table public.signature_requests
  add constraint signature_requests_itm_report_signing_in_organization
    foreign key (itm_report_signing_id, organization_id)
    references public.itm_report_signings (id, organization_id) on delete restrict,
  drop constraint signature_requests_one_document,
  add constraint signature_requests_one_document
    check (num_nonnulls(training_record_id, test_sheet_id, itm_report_signing_id) = 1),
  add constraint signature_requests_client_unless_organization
    check ((client_id is null) = (itm_report_signing_id is not null)),
  drop constraint signature_requests_slot_of_document,
  add constraint signature_requests_slot_of_document check (
    case
      when itm_report_signing_id is not null then slot::text in ('legal_representative', 'head_of_service')
      when test_sheet_id is not null then slot::text in ('trainee', 'examiner')
      else slot::text not in ('examiner', 'legal_representative', 'head_of_service')
    end
  ),
  add constraint signature_requests_id_itm_report_signing_slot_key
    unique (id, itm_report_signing_id, slot);

create unique index signature_requests_live_itm_report_slot_key
  on public.signature_requests (itm_report_signing_id, slot)
  where state <> 'void' and itm_report_signing_id is not null;
create index signature_requests_itm_report_signing_id_idx
  on public.signature_requests (itm_report_signing_id);

-- A report is the owners' (ADR 051), so are its requests; its signers read their own by the
-- policy that lets every signer read theirs.
drop policy "members read their signature requests" on public.signature_requests;
create policy "members read their signature requests"
  on public.signature_requests for select to authenticated
  using (
    organization_id = (select public.current_organization_id())
    and (itm_report_signing_id is null or (select public.is_organization_owner()))
  );

-- Each slot goes to the person it names, never to someone signing on their behalf: the head of the
-- service is the member linked to that role; the certificate holder, the member whose name is the
-- legal representative's, which the API matches when it proposes them.
create function public.itm_report_signer_has_standing(
  p_account_id uuid,
  p_organization_id uuid,
  p_slot public.signer_slot
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
    where m.user_id = p_account_id and m.organization_id = p_organization_id
  )
  and (
    p_slot::text <> 'head_of_service'
    or exists (
      select 1 from public.organizations o
      where o.id = p_organization_id and o.head_of_service_user_id = p_account_id
    )
  );
$$;

create or replace function public.check_signature_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.itm_report_signing_id is not null then
    if new.slot not in ('legal_representative', 'head_of_service') then
      raise exception 'slot_not_on_report' using errcode = 'SIG03';
    end if;
    if new.signer_account_id is null then
      return new;
    end if;
    if not public.itm_report_signer_has_standing(new.signer_account_id, new.organization_id, new.slot) then
      raise exception 'signer_not_of_organization' using errcode = 'SIG05';
    end if;
    return new;
  end if;

  if new.test_sheet_id is not null then
    if new.slot not in ('trainee', 'examiner') then
      raise exception 'slot_not_on_sheet' using errcode = 'SIG03';
    end if;
    if new.signer_account_id is null then
      return new;
    end if;
    if not public.test_sheet_signer_has_standing(
      new.signer_account_id, new.organization_id, new.client_id, new.test_sheet_id, new.slot
    ) then
      raise exception 'signer_not_of_client' using errcode = 'SIG05';
    end if;
    if new.slot = 'trainee' and new.state = 'pending' and exists (
      select 1
      from public.employee_signing_agreements a
      join public.test_sheets s on s.employee_id = a.employee_id
      where s.id = new.test_sheet_id and a.state = 'withdrawn'
    ) then
      raise exception 'agreement_withdrawn' using errcode = 'SIG05';
    end if;
    return new;
  end if;

  if not coalesce(public.training_record_has_slot(new.training_record_id, new.slot), false) then
    raise exception 'slot_not_on_record' using errcode = 'SIG03';
  end if;
  if new.signer_account_id is null then
    return new;
  end if;
  if not public.signer_has_standing(
    new.signer_account_id, new.organization_id, new.client_id, new.training_record_id, new.slot
  ) then
    raise exception 'signer_not_of_client' using errcode = 'SIG05';
  end if;
  if new.slot = 'trainee' and new.state = 'pending' and exists (
    select 1
    from public.employee_signing_agreements a
    join public.training_records r on r.employee_id = a.employee_id
    where r.id = new.training_record_id and a.state = 'withdrawn'
  ) then
    raise exception 'agreement_withdrawn' using errcode = 'SIG05';
  end if;
  return new;
end;
$$;

drop trigger signature_requests_check on public.signature_requests;
create trigger signature_requests_check
  before insert or update of signer_account_id, slot, training_record_id, test_sheet_id, itm_report_signing_id, client_id
  on public.signature_requests
  for each row execute function public.check_signature_request();

create or replace function public.void_requests_without_standing(
  p_account_id uuid,
  p_organization_id uuid,
  p_client_id uuid
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.signature_requests q
  set state = 'void', voided_at = now(), void_reason = 'signer_left'
  where q.state = 'pending'
    and q.signer_account_id = p_account_id
    and (p_organization_id is null or q.organization_id = p_organization_id)
    and (p_client_id is null or q.client_id = p_client_id)
    and not case
      when q.itm_report_signing_id is not null then public.itm_report_signer_has_standing(
        q.signer_account_id, q.organization_id, q.slot
      )
      when q.test_sheet_id is not null then public.test_sheet_signer_has_standing(
        q.signer_account_id, q.organization_id, q.client_id, q.test_sheet_id, q.slot
      )
      else public.signer_has_standing(
        q.signer_account_id, q.organization_id, q.client_id, q.training_record_id, q.slot
      )
    end;
$$;

-- A head of the service linked to someone else, or to no one, no longer signs as head.
create function public.void_requests_of_former_head_of_service()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.void_requests_without_standing(old.head_of_service_user_id, new.id, null);
  return null;
end;
$$;

create trigger organizations_void_requests_of_former_head_of_service
  after update of head_of_service_user_id on public.organizations
  for each row
  when (old.head_of_service_user_id is not null
    and old.head_of_service_user_id is distinct from new.head_of_service_user_id)
  execute function public.void_requests_of_former_head_of_service();

-- The evidence of ADR 023 for one slot, written once. A signature of a round voided later stays,
-- void with its round. Paper signatures are not recorded: the report is printed and signed whole.
create table public.itm_report_signatures (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  itm_report_signing_id uuid not null,
  slot public.signer_slot not null,
  request_id uuid not null unique,
  signer_account_id uuid not null references auth.users (id) on delete restrict,
  signer_name text not null,
  signer_job_title text,
  channel text not null,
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
  constraint itm_report_signatures_signing_in_organization
    foreign key (itm_report_signing_id, organization_id)
    references public.itm_report_signings (id, organization_id) on delete restrict,
  constraint itm_report_signatures_request_of_slot
    foreign key (request_id, itm_report_signing_id, slot)
    references public.signature_requests (id, itm_report_signing_id, slot) on delete restrict,
  constraint itm_report_signatures_signing_slot_key unique (itm_report_signing_id, slot),
  constraint itm_report_signatures_slot_valid check (slot::text in ('legal_representative', 'head_of_service')),
  constraint itm_report_signatures_channel_valid check (channel in ('email', 'sms')),
  constraint itm_report_signatures_signer_name_length check (char_length(btrim(signer_name)) between 1 and 160),
  constraint itm_report_signatures_signer_job_title_length check (char_length(btrim(signer_job_title)) between 1 and 160),
  constraint itm_report_signatures_digests check (
    digest_before ~ '^[0-9a-f]{64}$' and digest_after ~ '^[0-9a-f]{64}$'
  )
);

create index itm_report_signatures_organization_id_idx on public.itm_report_signatures (organization_id);
create index itm_report_signatures_signer_account_id_idx on public.itm_report_signatures (signer_account_id);
create index itm_report_signatures_signing_session_id_idx on public.itm_report_signatures (signing_session_id);

create function public.check_itm_report_signature()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  request public.signature_requests;
  signing public.itm_report_signings;
  session public.signing_sessions;
begin
  select * into request from public.signature_requests q where q.id = new.request_id for update;
  if not found then
    return new;
  end if;
  if request.signer_account_id is distinct from new.signer_account_id then
    raise exception 'signer_not_addressed' using errcode = 'SIG05';
  end if;
  if request.state <> 'pending' then
    raise exception 'request_not_pending' using errcode = 'SIG08';
  end if;
  select * into signing from public.itm_report_signings s where s.id = new.itm_report_signing_id for share;
  if signing.voided_at is not null then
    raise exception 'request_not_pending' using errcode = 'SIG08';
  end if;

  select * into session from public.signing_sessions s where s.id = new.signing_session_id;
  if not found
    or session.account_id <> new.signer_account_id
    or session.verified_at is null
    or session.channel <> new.channel
    or session.address <> new.address
    or not exists (
      select 1 from public.signing_session_items i
      where i.session_id = session.id and i.request_id = new.request_id
    )
  then
    raise exception 'session_mismatch' using errcode = 'SIG09';
  end if;
  if not public.itm_report_signer_has_standing(new.signer_account_id, new.organization_id, new.slot) then
    raise exception 'signer_not_of_organization' using errcode = 'SIG05';
  end if;
  new.code_sent_at := session.code_sent_at;
  new.code_verified_at := session.verified_at;
  return new;
end;
$$;

create trigger itm_report_signatures_check
  before insert on public.itm_report_signatures
  for each row execute function public.check_itm_report_signature();

create function public.settle_itm_report_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.signature_requests q
  set state = 'signed', signing_session_id = new.signing_session_id
  where q.id = new.request_id;
  return null;
end;
$$;

create trigger itm_report_signatures_settle_request
  after insert on public.itm_report_signatures
  for each row execute function public.settle_itm_report_request();

create trigger itm_report_signatures_written_once
  before update or delete on public.itm_report_signatures
  for each row execute function public.protect_test_sheet_signature();

create trigger itm_report_signatures_never_truncated
  before truncate on public.itm_report_signatures
  for each statement execute function public.protect_test_sheet_signature();

-- What the signatures were given on changes: the format no longer changes once signing has started
-- or the report is marked sent (ADR 051), and any other change to what the report says voids the
-- live round, its pending requests and the signatures given, in the same statement.
create function public.void_itm_report_signing_of_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  live uuid;
begin
  select s.id into live
  from public.itm_report_signings s
  where s.itm_report_id = new.id and s.voided_at is null
  for update;

  if new.format is distinct from old.format and (live is not null or old.sent_on is not null) then
    raise exception 'itm_report_format_locked' using errcode = 'ITM02';
  end if;
  if live is not null
    and (new.report_number, new.report_date, new.overrides, new.frozen)
      is distinct from (old.report_number, old.report_date, old.overrides, old.frozen)
  then
    update public.itm_report_signings s
    set voided_at = now(), void_reason = 'report_changed'
    where s.id = live;
    update public.signature_requests q
    set state = 'void', voided_at = now(), void_reason = 'report_changed'
    where q.itm_report_signing_id = live and q.state <> 'void';
  end if;
  return new;
end;
$$;

create trigger itm_reports_void_signing_of_change
  before update on public.itm_reports
  for each row execute function public.void_itm_report_signing_of_change();

-- Starting is the API's, with the secret key: it checks the semester and matches the signers to the
-- people the slots name, and stores the PDF the round points to. `p_updated_at` is the report row's
-- as the API read it (null for none), so a change in between refuses the start.
create function public.start_itm_report_signing(
  p_organization_id uuid,
  p_started_by uuid,
  p_year smallint,
  p_half smallint,
  p_updated_at timestamptz,
  p_frozen jsonb,
  p_storage_path text,
  p_digest text,
  p_requests jsonb
)
returns public.itm_report_signings
language plpgsql
security definer
set search_path = ''
as $$
declare
  report public.itm_reports;
  item jsonb;
  started public.itm_report_signings;
begin
  if not exists (
    select 1 from public.organization_members m
    where m.user_id = p_started_by and m.organization_id = p_organization_id and m.role = 'owner'
  ) then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  if jsonb_typeof(p_requests) <> 'array' or jsonb_array_length(p_requests) = 0 then
    raise exception 'itm_report_no_signer' using errcode = 'ITM03';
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
  if exists (
    select 1 from public.itm_report_signings s where s.itm_report_id = report.id and s.voided_at is null
  ) then
    raise exception 'itm_report_signing_started' using errcode = 'ITM06';
  end if;

  update public.itm_reports r
  set frozen = p_frozen, frozen_at = coalesce(r.frozen_at, now())
  where r.id = report.id;

  insert into public.itm_report_signings (
    organization_id, itm_report_id, year, half, round, storage_path, digest, started_by
  )
  values (
    p_organization_id, report.id, report.year, report.half,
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

  return started;
end;
$$;

-- The Semnături list: a report's signing is one row per signer, without a client or workers.
create or replace view public.signature_list
with (security_invoker = true) as
select
  w.training_id as id,
  'training'::text as kind,
  w.organization_id,
  w.signer_account_id,
  w.client_id,
  c.legal_name as client_name,
  t.domain,
  t.phase,
  null::public.knowledge_test as test,
  t.held_on as day,
  t.phase::text as subject,
  array_remove(array[
    case when bool_or(w.as_trainer) then 'trainer' end,
    case when bool_or(w.as_verifier) then 'verifier' end,
    case when bool_or(w.as_admitter) then 'admitter' end
  ], null) as slots,
  min(w.issued_at) as issued_at,
  sum(w.request_count)::integer as signature_count,
  count(*)::integer as worker_count,
  string_agg(
    lower(public.unaccent_immutable(e.last_name || ' ' || e.first_name)),
    ' | ' order by e.last_name, e.first_name
  ) as search_names,
  jsonb_agg(
    jsonb_build_object(
      'employeeId', e.id,
      'lastName', e.last_name,
      'firstName', e.first_name,
      'agreement', case when a.employee_id is not null then jsonb_build_object(
        'state', a.state,
        'employeeSignedAt', a.employee_signed_at,
        'employerSignedAt', a.employer_signed_at
      ) end,
      'requests', w.requests
    )
    order by e.last_name, e.first_name
  ) as workers,
  null::smallint as semester_year,
  null::smallint as semester_half,
  null::jsonb as requests
from (
  select
    r.organization_id,
    r.signer_account_id,
    r.client_id,
    rec.training_id,
    rec.employee_id,
    bool_or(r.slot::text = 'trainer') as as_trainer,
    bool_or(r.slot::text = 'verifier') as as_verifier,
    bool_or(r.slot::text = 'admitter') as as_admitter,
    min(r.issued_at) as issued_at,
    count(*) as request_count,
    jsonb_agg(jsonb_build_object('id', r.id, 'slot', r.slot) order by r.slot) as requests
  from public.signature_requests r
  join public.training_records rec on rec.id = r.training_record_id and rec.client_id = r.client_id
  where r.state = 'pending' and r.slot::text in ('trainer', 'verifier', 'admitter')
  group by r.organization_id, r.signer_account_id, r.client_id, rec.training_id, rec.id
) w
join public.trainings t on t.id = w.training_id and t.client_id = w.client_id
join public.clients c on c.id = w.client_id
join public.employees e on e.id = w.employee_id and e.client_id = w.client_id
left join public.employee_signing_agreements a on a.employee_id = e.id
group by w.organization_id, w.signer_account_id, w.client_id, w.training_id, c.legal_name, t.domain, t.phase, t.held_on
union all
select
  s.id,
  'test_sheet'::text as kind,
  r.organization_id,
  r.signer_account_id,
  r.client_id,
  c.legal_name as client_name,
  tr.domain,
  null::public.training_phase as phase,
  tr.test,
  tr.taken_on as day,
  'test'::text as subject,
  array['examiner'] as slots,
  min(r.issued_at) as issued_at,
  count(*)::integer as signature_count,
  1 as worker_count,
  lower(public.unaccent_immutable(e.last_name || ' ' || e.first_name)) as search_names,
  jsonb_build_array(jsonb_build_object(
    'employeeId', e.id,
    'lastName', e.last_name,
    'firstName', e.first_name,
    'agreement', case when a.employee_id is not null then jsonb_build_object(
      'state', a.state,
      'employeeSignedAt', a.employee_signed_at,
      'employerSignedAt', a.employer_signed_at
    ) end,
    'requests', jsonb_agg(jsonb_build_object('id', r.id, 'slot', r.slot) order by r.slot)
  )) as workers,
  null::smallint as semester_year,
  null::smallint as semester_half,
  null::jsonb as requests
from public.signature_requests r
join public.test_sheets s on s.id = r.test_sheet_id and s.client_id = r.client_id
join public.test_results tr on tr.id = s.test_result_id and tr.client_id = s.client_id
join public.clients c on c.id = r.client_id
join public.employees e on e.id = s.employee_id and e.client_id = s.client_id
left join public.employee_signing_agreements a on a.employee_id = e.id
where r.state = 'pending' and r.slot::text = 'examiner'
group by r.organization_id, r.signer_account_id, r.client_id, s.id, c.legal_name, tr.domain, tr.test, tr.taken_on, e.id, a.employee_id
union all
select
  g.id,
  'itm_report'::text as kind,
  r.organization_id,
  r.signer_account_id,
  null::uuid as client_id,
  null::text as client_name,
  null::public.training_domain as domain,
  null::public.training_phase as phase,
  null::public.knowledge_test as test,
  make_date(g.year, g.half * 6, case g.half when 1 then 30 else 31 end) as day,
  'itm_report'::text as subject,
  array_agg(r.slot::text order by r.slot) as slots,
  min(r.issued_at) as issued_at,
  count(*)::integer as signature_count,
  0 as worker_count,
  null::text as search_names,
  '[]'::jsonb as workers,
  g.year as semester_year,
  g.half as semester_half,
  jsonb_agg(jsonb_build_object('id', r.id, 'slot', r.slot) order by r.slot) as requests
from public.signature_requests r
join public.itm_report_signings g on g.id = r.itm_report_signing_id
where r.state = 'pending'
group by r.organization_id, r.signer_account_id, g.id, g.year, g.half;

comment on view public.signature_list is
  'Each signer''s pending signatures as trainer, verifier, admitter or examiner, one row per training or test sheet, and as certificate holder or head of the service, one row per ITM report signing, for the Semnături place (ADR 021, ADR 023, ADR 024, ADR 051).';
comment on column public.signature_list.id is
  'The training''s id, the test sheet''s or the ITM report signing''s; unique for one signer, not across signers.';
comment on column public.signature_list.subject is
  'What the Ce semnezi filter matches: the training''s phase, `test`, or `itm_report`.';
comment on column public.signature_list.workers is
  'The workers whose record or sheet awaits the signer: the employee, their signing agreement or null, and the pending requests, `{id, slot}`. Empty for an ITM report signing.';
comment on column public.signature_list.semester_year is
  'The semester of an ITM report signing; null on the other rows.';
comment on column public.signature_list.semester_half is
  'The half of the year of an ITM report signing; null on the other rows.';
comment on column public.signature_list.requests is
  'An ITM report signing''s pending requests, `{id, slot}`; null on the other rows, whose requests are in `workers`.';

revoke all on function public.protect_itm_report_signing() from public, anon, authenticated;
revoke all on function public.itm_report_signer_has_standing(uuid, uuid, public.signer_slot) from public, anon, authenticated;
revoke all on function public.void_requests_of_former_head_of_service() from public, anon, authenticated;
revoke all on function public.check_itm_report_signature() from public, anon, authenticated;
revoke all on function public.settle_itm_report_request() from public, anon, authenticated;
revoke all on function public.void_itm_report_signing_of_change() from public, anon, authenticated;
revoke all on function public.start_itm_report_signing(uuid, uuid, smallint, smallint, timestamptz, jsonb, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.start_itm_report_signing(uuid, uuid, smallint, smallint, timestamptz, jsonb, text, text, jsonb) to service_role;

create trigger audit_insert after insert on public.itm_report_signings
  referencing new table as new_rows for each statement execute function audit.record_changes('id', 'round', 'version', 'void_reason');
create trigger audit_update after update on public.itm_report_signings
  referencing old table as old_rows new table as new_rows for each statement execute function audit.record_changes('id', 'round', 'version', 'void_reason');
create trigger audit_delete after delete on public.itm_report_signings
  referencing old table as old_rows for each statement execute function audit.record_changes('id', 'round', 'version', 'void_reason');
create trigger audit_insert after insert on public.itm_report_signatures
  referencing new table as new_rows for each statement execute function audit.record_changes('id', 'slot');
create trigger audit_update after update on public.itm_report_signatures
  referencing old table as old_rows new table as new_rows for each statement execute function audit.record_changes('id', 'slot');
create trigger audit_delete after delete on public.itm_report_signatures
  referencing old table as old_rows for each statement execute function audit.record_changes('id', 'slot');

alter table public.itm_report_signings enable row level security;
alter table public.itm_report_signatures enable row level security;

revoke all on table public.itm_report_signings from anon, authenticated;
revoke all on table public.itm_report_signatures from anon, authenticated;
grant select on table public.itm_report_signings to authenticated;
grant select on table public.itm_report_signatures to authenticated;
grant all on table public.itm_report_signings to service_role;
grant all on table public.itm_report_signatures to service_role;

create policy "owners read their organization's report signings"
  on public.itm_report_signings for select to authenticated
  using (
    organization_id = (select public.current_organization_id())
    and (select public.is_organization_owner())
  );

create policy "signers read the report signings addressed to them"
  on public.itm_report_signings for select to authenticated
  using (
    id in (
      select q.itm_report_signing_id from public.signature_requests q
      where q.signer_account_id = (select auth.uid()) and q.itm_report_signing_id is not null
    )
  );

create policy "owners read their organization's report signatures"
  on public.itm_report_signatures for select to authenticated
  using (
    organization_id = (select public.current_organization_id())
    and (select public.is_organization_owner())
  );

create policy "signers read their own report signatures"
  on public.itm_report_signatures for select to authenticated
  using (signer_account_id = (select auth.uid()));
