create type public.worker_marital_status as enum ('married', 'single', 'divorced', 'widowed');
create type public.work_accident_kind as enum ('accident', 'dangerous_incident', 'commute', 'road', 'missing_person');
create type public.work_accident_consequence as enum (
  'unknown', 'minor', 'temporary_incapacity', 'obvious_invalidity', 'confirmed_invalidity', 'death'
);
create type public.work_accident_route as enum ('commission', 'itm', 'minor');
create type public.work_accident_start as enum ('event', 'medical_certificate');
create type public.work_accident_ending as enum ('none', 'registered', 'not_work_accident', 'declaration_archived');
create type public.work_accident_step_key as enum (
  'medical_declaration', 'communication', 'commission_decision', 'scene_note', 'scene_changes',
  'statements', 'evidence', 'investigation', 'dossier_to_itm', 'dossier_rework', 'itm_approval',
  'inspector_documents', 'itm_report', 'minor_report', 'fiam', 'fiam_annex', 'registers'
);
create type public.work_accident_incapacity_outcome as enum ('return_to_work', 'invalidity', 'death');
create type public.work_accident_sending_channel as enum ('email', 'post', 'in_person', 'online_form');
create type public.work_accident_sending_answer as enum ('approved', 'returned', 'other');
create type public.work_accident_commission_role as enum ('chair', 'member');
create type public.work_accident_statement_role as enum ('victim', 'witness', 'other', 'medical_declaration');
create type public.work_accident_statement_state as enum ('requested', 'signed', 'in_dossier', 'on_paper', 'voided');
create type public.work_accident_id_document_type as enum ('ci', 'passport', 'residence_permit');

alter table public.employees
  add column cor_code text check (cor_code ~ '^[0-9]{6}$'),
  add column citizenship text check (char_length(btrim(citizenship)) between 1 and 100),
  add column first_employment_on date,
  add column occupation_started_on date,
  add column marital_status public.worker_marital_status,
  add column children_in_care smallint check (children_in_care >= 0),
  add column minor_children_in_care smallint check (minor_children_in_care >= 0),
  add column other_dependants smallint check (other_dependants >= 0),
  add constraint employees_minor_children_in_care check (minor_children_in_care <= children_in_care);

create table public.work_accident_cases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  kind public.work_accident_kind not null,
  occurred_at timestamptz not null,
  workplace_id uuid,
  outside_company_name text check (char_length(btrim(outside_company_name)) between 1 and 300),
  outside_address text check (char_length(btrim(outside_address)) between 1 and 500),
  -- The ITM of the county where the event happened receives the dossier (Norme art. 125). A
  -- workplace carries its county; another place carries its own here.
  outside_county_code public.county_code,
  exact_place text check (char_length(btrim(exact_place)) between 1 and 500),
  description text not null check (char_length(btrim(description)) between 1 and 10000),
  suggested_route public.work_accident_route not null,
  route_override public.work_accident_route check (route_override = 'itm'),
  start public.work_accident_start not null,
  ending public.work_accident_ending not null default 'none',
  closed_at timestamptz,
  hours_worked numeric check (hours_worked between 0 and 24),
  shifts_worked smallint check (shifts_worked between 0 and 24),
  unit_caen text check (unit_caen ~ '^[0-9]{4}$'),
  ownership_form text check (char_length(btrim(ownership_form)) between 1 and 150),
  scene_changed boolean not null default false,
  minor_statements_taken boolean not null default false,
  minor_dossier_requested boolean not null default false,
  missing_person_court_ruled boolean not null default false,
  investigation_ended_on date,
  dossier_returned_on date,
  itm_approval_received_on date,
  itm_report_received_on date,
  deleting_at timestamptz,
  communication_completed_at timestamptz,
  created_by uuid references auth.users on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint work_accident_cases_client_in_organization foreign key (client_id, organization_id)
    references public.clients (id, organization_id) on delete restrict,
  constraint work_accident_cases_workplace_in_client foreign key (workplace_id, client_id)
    references public.client_workplaces (id, client_id) on delete restrict,
  constraint work_accident_cases_county_of_other_place check (workplace_id is null or outside_county_code is null),
  unique (id, client_id, organization_id),
  check ((workplace_id is not null and num_nonnulls(outside_company_name, outside_address) = 0)
    or (workplace_id is null and num_nonnulls(outside_company_name, outside_address) = 2)),
  check ((ending = 'none') = (closed_at is null)),
  check (ending <> 'declaration_archived' or start = 'medical_certificate')
);
create index work_accident_cases_client_occurred_idx on public.work_accident_cases (client_id, occurred_at desc, id);
create index work_accident_cases_organization_idx on public.work_accident_cases (organization_id);
create index work_accident_cases_workplace_idx on public.work_accident_cases (workplace_id) where workplace_id is not null;

create table public.work_accident_victims (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  case_id uuid not null,
  employee_id uuid,
  outside_name text check (char_length(btrim(outside_name)) between 1 and 300),
  outside_cnp text check (outside_cnp ~ '^[0-9]{13}$'),
  outside_employer_name text check (char_length(btrim(outside_employer_name)) between 1 and 300),
  consequence public.work_accident_consequence not null,
  registering_employer_name text check (char_length(btrim(registering_employer_name)) between 1 and 300),
  worker_facts_override jsonb not null default '{}' check (jsonb_typeof(worker_facts_override) = 'object'),
  created_at timestamptz not null default now(),
  constraint work_accident_victims_case foreign key (case_id, client_id, organization_id)
    references public.work_accident_cases (id, client_id, organization_id) on delete cascade,
  constraint work_accident_victims_employee foreign key (employee_id, client_id)
    references public.employees (id, client_id) on delete restrict,
  unique (id, case_id),
  unique (case_id, employee_id),
  check ((employee_id is not null and num_nonnulls(outside_name, outside_cnp, outside_employer_name) = 0)
    or (employee_id is null and outside_name is not null and outside_employer_name is not null))
);
create index work_accident_victims_employee_idx on public.work_accident_victims (employee_id) where employee_id is not null;

create table public.work_accident_incapacity_periods (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  case_id uuid not null,
  victim_id uuid not null,
  started_on date not null,
  ended_on date,
  outcome public.work_accident_incapacity_outcome,
  constraint work_accident_periods_case foreign key (case_id, client_id, organization_id)
    references public.work_accident_cases (id, client_id, organization_id) on delete cascade,
  constraint work_accident_periods_victim foreign key (victim_id, case_id)
    references public.work_accident_victims (id, case_id) on delete cascade,
  unique (victim_id, started_on),
  check ((ended_on is null) = (outcome is null) and (ended_on is null or ended_on >= started_on))
);
create index work_accident_periods_case_idx on public.work_accident_incapacity_periods (case_id);

create table public.work_accident_steps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  case_id uuid not null,
  step public.work_accident_step_key not null,
  victim_id uuid,
  completed_at timestamptz,
  note text check (char_length(btrim(note)) between 1 and 4000),
  extended_due_on date,
  constraint work_accident_steps_case foreign key (case_id, client_id, organization_id)
    references public.work_accident_cases (id, client_id, organization_id) on delete cascade,
  constraint work_accident_steps_victim foreign key (victim_id, case_id)
    references public.work_accident_victims (id, case_id) on delete cascade deferrable initially deferred,
  unique nulls not distinct (case_id, step, victim_id),
  check ((victim_id is not null) = (step in ('fiam', 'fiam_annex'))),
  check (extended_due_on is null or (step = 'investigation' and note is not null))
);
create index work_accident_steps_victim_idx on public.work_accident_steps (victim_id) where victim_id is not null;

create table public.work_accident_sendings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  case_id uuid not null,
  step public.work_accident_step_key not null,
  victim_id uuid,
  sent_on date not null,
  recipient text not null check (char_length(btrim(recipient)) between 1 and 300),
  channel public.work_accident_sending_channel not null,
  registration_number text check (char_length(btrim(registration_number)) between 1 and 150),
  answer public.work_accident_sending_answer,
  answer_note text check (char_length(btrim(answer_note)) between 1 and 4000),
  created_at timestamptz not null default now(),
  constraint work_accident_sendings_case foreign key (case_id, client_id, organization_id)
    references public.work_accident_cases (id, client_id, organization_id) on delete cascade,
  constraint work_accident_sendings_victim foreign key (victim_id, case_id)
    references public.work_accident_victims (id, case_id) deferrable initially deferred,
  unique (id, case_id),
  check ((victim_id is not null) = (step in ('fiam', 'fiam_annex')))
);
create index work_accident_sendings_case_idx on public.work_accident_sendings (case_id);
create index work_accident_sendings_victim_idx on public.work_accident_sendings (victim_id) where victim_id is not null;

create table public.work_accident_evidence_files (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  case_id uuid not null,
  replaces_id uuid,
  original_file_name text not null check (char_length(btrim(original_file_name)) between 1 and 255),
  explanation text not null check (char_length(btrim(explanation)) between 1 and 4000),
  mime_type text not null check (mime_type in (
    'application/pdf', 'image/jpeg', 'image/png',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel'
  )),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes integer not null check (size_bytes between 1 and 26214400),
  storage_path text generated always as (
    organization_id::text || '/' || client_id::text || '/work-accidents/' || case_id::text || '/' || id::text
  ) stored unique,
  uploaded_by uuid references auth.users on delete set null default auth.uid(),
  ready_at timestamptz,
  locked_at timestamptz,
  deleting_at timestamptz,
  created_at timestamptz not null default now(),
  constraint work_accident_evidence_case foreign key (case_id, client_id, organization_id)
    references public.work_accident_cases (id, client_id, organization_id) on delete restrict,
  constraint work_accident_evidence_replaces foreign key (replaces_id, case_id)
    references public.work_accident_evidence_files (id, case_id) on delete set null (replaces_id),
  unique (id, case_id),
  check (id <> replaces_id),
  check (locked_at is null or (ready_at is not null and deleting_at is null))
);
create index work_accident_evidence_case_idx on public.work_accident_evidence_files (case_id);
create index work_accident_evidence_replaces_idx on public.work_accident_evidence_files (replaces_id) where replaces_id is not null;

create table public.work_accident_sending_files (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  case_id uuid not null,
  sending_id uuid not null,
  evidence_file_id uuid not null,
  constraint work_accident_sending_files_case foreign key (case_id, client_id, organization_id)
    references public.work_accident_cases (id, client_id, organization_id) on delete cascade,
  constraint work_accident_sending_files_sending foreign key (sending_id, case_id)
    references public.work_accident_sendings (id, case_id) on delete cascade,
  constraint work_accident_sending_files_evidence foreign key (evidence_file_id, case_id)
    references public.work_accident_evidence_files (id, case_id) on delete restrict,
  unique (sending_id, evidence_file_id)
);
create index work_accident_sending_files_case_idx on public.work_accident_sending_files (case_id);
create index work_accident_sending_files_evidence_idx on public.work_accident_sending_files (evidence_file_id);

create table public.work_accident_commission_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  case_id uuid not null,
  user_id uuid references auth.users on delete cascade,
  name text check (char_length(btrim(name)) between 1 and 300),
  job_title text check (char_length(btrim(job_title)) between 1 and 300),
  role public.work_accident_commission_role not null,
  sort_order integer not null check (sort_order >= 0),
  constraint work_accident_commission_case foreign key (case_id, client_id, organization_id)
    references public.work_accident_cases (id, client_id, organization_id) on delete cascade,
  unique (case_id, sort_order),
  unique (case_id, user_id),
  check ((user_id is not null and num_nonnulls(name, job_title) = 0)
    or (user_id is null and num_nonnulls(name, job_title) = 2))
);
create unique index work_accident_commission_one_chair_idx
  on public.work_accident_commission_members (case_id) where role = 'chair';
create index work_accident_commission_organization_idx on public.work_accident_commission_members (organization_id);
create index work_accident_commission_user_idx on public.work_accident_commission_members (user_id) where user_id is not null;

create table public.work_accident_statements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  case_id uuid not null,
  employee_id uuid,
  outside_name text check (char_length(btrim(outside_name)) between 1 and 300),
  outside_employer_name text check (char_length(btrim(outside_employer_name)) between 1 and 300),
  victim_id uuid,
  role public.work_accident_statement_role not null,
  state public.work_accident_statement_state not null default 'requested',
  requested_by uuid references auth.users on delete set null default auth.uid(),
  requested_at timestamptz not null default now(),
  signed_at timestamptz,
  filed_at timestamptz,
  filed_by uuid references auth.users on delete set null,
  voided_at timestamptz,
  voided_by uuid references auth.users on delete set null,
  void_reason text check (char_length(btrim(void_reason)) between 1 and 4000),
  parent_one_first_name text,
  parent_two_first_name text,
  id_document_type public.work_accident_id_document_type,
  id_document_series text,
  id_document_number text,
  id_document_issuer text,
  id_document_issued_on date,
  missing_worker_fields jsonb check (jsonb_typeof(missing_worker_fields) = 'object'),
  statement_text text,
  id_photo_path text,
  signed_pdf_path text,
  signature_evidence_path text,
  typed_copy_path text,
  paper_original_path text,
  id_photo_deleted_at timestamptz,
  storage_prefix text generated always as (
    organization_id::text || '/' || client_id::text || '/work-accidents/' || case_id::text || '/statements/' || id::text
  ) stored,
  constraint work_accident_statements_case foreign key (case_id, client_id, organization_id)
    references public.work_accident_cases (id, client_id, organization_id) on delete cascade,
  constraint work_accident_statements_employee foreign key (employee_id, client_id)
    references public.employees (id, client_id) on delete restrict,
  constraint work_accident_statements_victim foreign key (victim_id, case_id)
    references public.work_accident_victims (id, case_id) deferrable initially deferred,
  unique (id, case_id),
  unique (storage_prefix),
  check ((employee_id is not null and num_nonnulls(outside_name, outside_employer_name) = 0)
    or (employee_id is null and num_nonnulls(outside_name, outside_employer_name) = 2
      and state in ('on_paper', 'in_dossier', 'voided') and signed_at is null)),
  check (role <> 'victim' or victim_id is not null),
  check (state <> 'signed' or signed_at is not null),
  check (state not in ('requested', 'on_paper') or signed_at is null),
  check (state <> 'in_dossier' or filed_at is not null),
  check (filed_at is null or state in ('in_dossier', 'voided')),
  check (filed_by is null or filed_at is not null),
  check ((state = 'voided') = (voided_at is not null) and (state = 'voided') = (void_reason is not null)),
  check (voided_by is null or voided_at is not null),
  check (id_photo_deleted_at is null or id_photo_path is null),
  check (id_photo_path = storage_prefix || '/id-photo'),
  check (signed_pdf_path = storage_prefix || '/signed.pdf'),
  check (signature_evidence_path = storage_prefix || '/signature-evidence'),
  check (typed_copy_path = storage_prefix || '/typed-copy.pdf'),
  check (paper_original_path = storage_prefix || '/paper-original')
);
create index work_accident_statements_case_idx on public.work_accident_statements (case_id);
create index work_accident_statements_organization_idx on public.work_accident_statements (organization_id);
create index work_accident_statements_employee_idx on public.work_accident_statements (employee_id) where employee_id is not null;
create index work_accident_statements_victim_idx on public.work_accident_statements (victim_id) where victim_id is not null;

create function public.protect_work_accident_case()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := clock_timestamp();
    if old.ending <> 'none' and new.ending <> 'none' and old.deleting_at is null and new.deleting_at is null then
      raise exception 'work_accident_closed' using errcode = 'WAC01';
    end if;
    if old.deleting_at is not null and new.deleting_at is distinct from old.deleting_at then
      raise exception 'work_accident_closed' using errcode = 'WAC01';
    end if;
  end if;
  if tg_op = 'DELETE' or new.deleting_at is not null or new.ending = 'declaration_archived' then
    if old.communication_completed_at is not null
      or exists (select 1 from public.work_accident_sendings where case_id = old.id and step = 'communication') then
      raise exception 'work_accident_communicated' using errcode = 'WAC02';
    end if;
  end if;
  if (tg_op = 'DELETE' or new.deleting_at is not null) and not (select public.is_organization_owner())
    and (select auth.uid()) is not null then
    raise insufficient_privilege;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger work_accident_cases_protect_state before update or delete on public.work_accident_cases
  for each row execute function public.protect_work_accident_case();
create trigger work_accident_cases_protect_lead before insert on public.work_accident_cases
  for each row execute function public.protect_rows_of_lead();

create function public.remember_work_accident_communication()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and new.organization_id is distinct from public.current_organization_id() then
    raise insufficient_privilege;
  end if;
  update public.work_accident_cases set communication_completed_at = new.completed_at
  where id = new.case_id and communication_completed_at is null;
  return new;
end;
$$;
create trigger work_accident_steps_remember_communication after insert or update on public.work_accident_steps
  for each row when (new.step = 'communication' and new.completed_at is not null)
  execute function public.remember_work_accident_communication();
revoke all on function public.remember_work_accident_communication() from public, anon, authenticated;

create function public.touch_open_work_accident()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_case public.work_accident_cases;
begin
  select * into v_case from public.work_accident_cases
    where id = coalesce(new.case_id, old.case_id) for no key update;
  if not found and tg_op = 'DELETE' then return old; end if;
  if tg_table_name = 'work_accident_evidence_files' and tg_op <> 'INSERT' and v_case.deleting_at is not null then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'work_accident_evidence_files' and tg_op <> 'INSERT' and v_case.ending <> 'none' then
    if old.ready_at is null and (tg_op = 'DELETE' or (new.ready_at is null and new.deleting_at is not null)) then
      return coalesce(new, old);
    end if;
  end if;
  if v_case.ending <> 'none' or v_case.deleting_at is not null then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  update public.work_accident_cases set updated_at = clock_timestamp() where id = v_case.id;
  return coalesce(new, old);
end;
$$;

create function public.protect_work_accident_evidence()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and coalesce(new.organization_id, old.organization_id) is distinct from public.current_organization_id() then
    raise insufficient_privilege;
  end if;
  if tg_op = 'INSERT' then
    if new.replaces_id is not null and not exists (
      select 1 from public.work_accident_evidence_files
      where id = new.replaces_id and case_id = new.case_id and ready_at is not null and deleting_at is null
    ) then
      raise exception 'work_accident_evidence_unavailable' using errcode = 'WAC04';
    end if;
    return new;
  end if;
  if old.locked_at is not null and (tg_op = 'DELETE' or new.deleting_at is not null) then
    raise exception 'work_accident_evidence_locked' using errcode = 'WAC03';
  end if;
  if tg_op = 'DELETE' and (old.deleting_at is null or exists (
    select 1 from storage.objects where bucket_id = 'client-files' and name = old.storage_path
  )) then
    raise exception 'work_accident_evidence_unavailable' using errcode = 'WAC04';
  end if;
  if tg_op = 'UPDATE' and new.ready_at is distinct from old.ready_at and (
    old.ready_at is not null or new.ready_at is null or old.deleting_at is not null or not exists (
      select 1 from storage.objects where bucket_id = 'client-files' and name = old.storage_path
    )
  ) then
    raise exception 'work_accident_evidence_unavailable' using errcode = 'WAC04';
  end if;
  if tg_op = 'UPDATE' and old.deleting_at is not null and new.deleting_at is distinct from old.deleting_at then
    raise exception 'work_accident_evidence_unavailable' using errcode = 'WAC04';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger work_accident_evidence_verify_state before insert or update or delete on public.work_accident_evidence_files
  for each row execute function public.protect_work_accident_evidence();
revoke all on function public.protect_work_accident_evidence() from public, anon, authenticated;

-- Only this trigger can set a file's first lock, and the sending and all its links share a transaction.
create function public.lock_work_accident_evidence()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and new.organization_id is distinct from public.current_organization_id() then
    raise insufficient_privilege;
  end if;
  update public.work_accident_evidence_files
  set locked_at = coalesce(locked_at, now())
  where id = new.evidence_file_id and case_id = new.case_id and ready_at is not null and deleting_at is null;
  if not found then
    raise exception 'work_accident_evidence_unavailable' using errcode = 'WAC04';
  end if;
  return new;
end;
$$;
create trigger work_accident_sending_files_lock after insert on public.work_accident_sending_files
  for each row execute function public.lock_work_accident_evidence();
revoke all on function public.lock_work_accident_evidence() from public, anon, authenticated;

-- Accident and medical facts are personal data. The audit log keeps column names, never values.
do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'work_accident_cases', 'work_accident_victims', 'work_accident_incapacity_periods',
    'work_accident_steps', 'work_accident_sendings', 'work_accident_evidence_files',
    'work_accident_sending_files', 'work_accident_commission_members', 'work_accident_statements'
  ]
  loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from public, anon, authenticated', v_table);
    if v_table in ('work_accident_cases', 'work_accident_evidence_files', 'work_accident_sending_files') then
      execute format('grant select on public.%I to authenticated', v_table);
    else
      execute format('grant select, insert on public.%I to authenticated', v_table);
    end if;
    execute format('grant all on public.%I to service_role', v_table);
    execute format('create policy members_read on public.%I for select to authenticated using (organization_id = (select public.current_organization_id()))', v_table);
    execute format('create policy members_insert on public.%I for insert to authenticated with check (organization_id = (select public.current_organization_id()))', v_table);
    execute format('create policy members_update on public.%I for update to authenticated using (organization_id = (select public.current_organization_id())) with check (organization_id = (select public.current_organization_id()))', v_table);
    execute format('create trigger archived_client before insert or update or delete on public.%I for each row execute function public.protect_rows_of_archived_client()', v_table);
    if v_table not in ('work_accident_cases', 'work_accident_commission_members', 'work_accident_statements') then
      execute format('create trigger touch_open_case before insert or update or delete on public.%I for each row execute function public.touch_open_work_accident()', v_table);
    end if;
    if v_table not in ('work_accident_cases', 'work_accident_sendings', 'work_accident_sending_files') then
      execute format('create policy members_delete on public.%I for delete to authenticated using (organization_id = (select public.current_organization_id()))', v_table);
      execute format('grant delete on public.%I to authenticated', v_table);
    end if;
    execute format('create trigger audit_insert after insert on public.%I referencing new table as new_rows for each statement execute function audit.record_changes(''id'')', v_table);
    execute format('create trigger audit_update after update on public.%I referencing old table as old_rows new table as new_rows for each statement execute function audit.record_changes(''id'')', v_table);
    execute format('create trigger audit_delete after delete on public.%I referencing old table as old_rows for each statement execute function audit.record_changes(''id'')', v_table);
  end loop;
end;
$$;

create policy owners_delete on public.work_accident_cases for delete to authenticated
  using (organization_id = (select public.current_organization_id()) and (select public.is_organization_owner()));
grant delete on public.work_accident_cases to authenticated;
grant update (kind, occurred_at, workplace_id, outside_company_name, outside_address, outside_county_code,
  exact_place, description, suggested_route, route_override, hours_worked, shifts_worked, unit_caen,
  ownership_form, scene_changed, minor_statements_taken, minor_dossier_requested, missing_person_court_ruled,
  investigation_ended_on, dossier_returned_on, itm_approval_received_on, itm_report_received_on,
  ending, closed_at, updated_at, deleting_at) on public.work_accident_cases to authenticated;
grant update (employee_id, outside_name, outside_cnp, outside_employer_name, consequence,
  registering_employer_name, worker_facts_override) on public.work_accident_victims to authenticated;
grant update (completed_at, note, extended_due_on) on public.work_accident_steps to authenticated;
grant update (registration_number, answer, answer_note) on public.work_accident_sendings to authenticated;
grant update (ready_at, deleting_at) on public.work_accident_evidence_files to authenticated;
grant update (user_id, name, job_title, role, sort_order) on public.work_accident_commission_members to authenticated;
grant update (state, signed_at, filed_at, filed_by, voided_at, voided_by, void_reason,
  parent_one_first_name, parent_two_first_name, id_document_type, id_document_series, id_document_number,
  id_document_issuer, id_document_issued_on, missing_worker_fields, statement_text,
  id_photo_path, signed_pdf_path, signature_evidence_path, typed_copy_path, paper_original_path,
  id_photo_deleted_at) on public.work_accident_statements to authenticated;
grant insert (id, organization_id, client_id, kind, occurred_at, workplace_id, outside_company_name,
  outside_address, outside_county_code, exact_place, description, suggested_route, route_override, start,
  hours_worked, shifts_worked, unit_caen, ownership_form, scene_changed, minor_statements_taken,
  minor_dossier_requested, missing_person_court_ruled) on public.work_accident_cases to authenticated;
grant insert (id, organization_id, client_id, case_id, replaces_id, original_file_name, explanation,
  mime_type, sha256, size_bytes) on public.work_accident_evidence_files to authenticated;

create policy participant_read on public.work_accident_statements for select to authenticated
  using (employee_id in (
    select p.employee_id from public.client_participants p
    where p.user_id = (select auth.uid()) and p.revoked_at is null
  ));
create policy participant_update_requested on public.work_accident_statements for update to authenticated
  using (state = 'requested' and employee_id in (
    select p.employee_id from public.client_participants p
    where p.user_id = (select auth.uid()) and p.revoked_at is null
  ))
  with check (state = 'requested' and employee_id in (
    select p.employee_id from public.client_participants p
    where p.user_id = (select auth.uid()) and p.revoked_at is null
  ));

create function public.check_work_accident_commission_member()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id is not null and not exists (
    select 1 from public.organization_members m
    where m.user_id = new.user_id and m.organization_id = new.organization_id
  ) then
    raise invalid_parameter_value using message = 'The commission member must belong to the organization.';
  end if;
  return new;
end;
$$;
create trigger check_member before insert or update of user_id on public.work_accident_commission_members
  for each row execute function public.check_work_accident_commission_member();
create trigger touch_open_case before insert or update on public.work_accident_commission_members
  for each row execute function public.touch_open_work_accident();
-- Removing an auth account also clears its seat on closed commissions.
create trigger touch_open_case_on_delete before delete on public.work_accident_commission_members
  for each row when (pg_trigger_depth() = 0) execute function public.touch_open_work_accident();
revoke all on function public.check_work_accident_commission_member() from public, anon, authenticated;

create function public.is_work_accident_commission_member(p_case_id uuid, p_user_id uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.work_accident_commission_members c
    join public.organization_members m on m.user_id = c.user_id and m.organization_id = c.organization_id
    where c.case_id = p_case_id and c.user_id = p_user_id
  );
$$;

create function public.protect_work_accident_statement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_case public.work_accident_cases;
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
    v_changes := v_changes || array['state', 'filed_by', 'filed_at', 'typed_copy_path'];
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
create trigger protect_statement before insert or update or delete on public.work_accident_statements
  for each row execute function public.protect_work_accident_statement();
revoke all on function public.protect_work_accident_statement() from public, anon, authenticated;

create policy members_read_case_evidence on storage.objects for select to authenticated
  using (bucket_id = 'client-files' and exists (
    select 1 from public.work_accident_evidence_files f where f.storage_path = name
  ));
create policy members_upload_pending_case_evidence on storage.objects for insert to authenticated
  with check (bucket_id = 'client-files' and exists (
    select 1 from public.work_accident_evidence_files f
    join public.work_accident_cases a on a.id = f.case_id
    join public.clients c on c.id = f.client_id
    where f.storage_path = name and f.uploaded_by = (select auth.uid()) and f.ready_at is null
      and f.deleting_at is null and a.ending = 'none' and a.deleting_at is null and c.archived_at is null
    for share of f, a, c
  ));
create policy members_remove_deleting_case_evidence on storage.objects for delete to authenticated
  using (bucket_id = 'client-files' and exists (
    select 1 from public.work_accident_evidence_files f join public.clients c on c.id = f.client_id
    where f.storage_path = name and f.deleting_at is not null and f.locked_at is null and c.archived_at is null
  ));

insert into storage.buckets (id, name, public)
values ('work-accident-statements', 'work-accident-statements', false);

create policy read_work_accident_statement_objects on storage.objects for select to authenticated
  using (bucket_id = 'work-accident-statements' and exists (
    select 1 from public.work_accident_statements s
    where s.storage_prefix = regexp_replace(name, '/[^/]+$', '')
      and (
        (s.organization_id = (select public.current_organization_id())
          and storage.filename(name) <> 'id-photo')
        or (s.organization_id = (select public.current_organization_id())
          and public.is_work_accident_commission_member(s.case_id, (select auth.uid())))
        or (s.employee_id in (
          select p.employee_id from public.client_participants p
          where p.user_id = (select auth.uid()) and p.revoked_at is null
        )
          and s.state = 'in_dossier' and name = s.signed_pdf_path)
      )
  ));

create schema if not exists private;

create function private.can_upload_work_accident_statement_object(p_name text)
returns boolean language sql security definer set search_path = '' as $$
  select exists (
    select 1 from public.work_accident_statements s
    join public.work_accident_cases a on a.id = s.case_id
    join public.clients c on c.id = s.client_id
    where s.storage_prefix = regexp_replace(p_name, '/[^/]+$', '')
      and a.ending = 'none' and a.deleting_at is null and c.archived_at is null
      and (
        (s.organization_id = (select public.current_organization_id()) and (
          (storage.filename(p_name) = 'id-photo' and s.state = 'requested' and s.id_photo_deleted_at is null)
          or (storage.filename(p_name) in ('signed.pdf', 'signature-evidence') and s.state = 'requested')
          or (storage.filename(p_name) = 'paper-original' and s.state in ('requested', 'on_paper'))
          or (storage.filename(p_name) = 'typed-copy.pdf' and s.state in ('signed', 'on_paper'))
        ))
        or (s.employee_id in (
          select p.employee_id from public.client_participants p
          where p.user_id = (select auth.uid()) and p.revoked_at is null
        )
          and s.state = 'requested' and s.id_photo_deleted_at is null and storage.filename(p_name) = 'id-photo')
      )
    for share of s, a, c
  );
$$;
revoke all on function private.can_upload_work_accident_statement_object(text) from public, anon;
grant execute on function private.can_upload_work_accident_statement_object(text) to authenticated;

create policy upload_work_accident_statement_objects on storage.objects for insert to authenticated
  with check (bucket_id = 'work-accident-statements' and private.can_upload_work_accident_statement_object(name));

alter table public.client_documents
  drop constraint client_documents_type_key,
  add column work_accident_case_id uuid,
  add column work_accident_victim_id uuid,
  add column work_accident_statement_id uuid,
  add constraint client_documents_work_accident_case foreign key (work_accident_case_id, client_id, organization_id)
    references public.work_accident_cases (id, client_id, organization_id) on delete cascade,
  add constraint client_documents_work_accident_victim foreign key (work_accident_victim_id, work_accident_case_id)
    references public.work_accident_victims (id, case_id) deferrable initially deferred,
  add constraint client_documents_work_accident_statement foreign key (work_accident_statement_id, work_accident_case_id)
    references public.work_accident_statements (id, case_id) deferrable initially deferred,
  -- Told apart by name, so a new case template needs no migration and no query of a client's
  -- documents by type can reach a case's.
  add constraint client_documents_work_accident_owner check (
    (work_accident_case_id is not null) = (type_key ~ '^(work_)?accident_')
    and (work_accident_case_id is null or document_group = 'other')
    and (work_accident_case_id is not null
      or num_nonnulls(work_accident_victim_id, work_accident_statement_id) = 0)
  );

create unique index client_documents_type_key
  on public.client_documents (client_id, type_key, period) nulls not distinct
  where work_accident_case_id is null;
create unique index client_documents_work_accident_type_idx
  on public.client_documents (work_accident_case_id, type_key, work_accident_victim_id, work_accident_statement_id)
  nulls not distinct where work_accident_case_id is not null;
create index client_documents_work_accident_victim_idx on public.client_documents (work_accident_victim_id)
  where work_accident_victim_id is not null;
create index client_documents_work_accident_statement_idx on public.client_documents (work_accident_statement_id)
  where work_accident_statement_id is not null;

create function public.protect_work_accident_document_owner()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from public.work_accident_cases
    where id = new.work_accident_case_id and deleting_at is null
    for share
  ) then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  return new;
end;
$$;
create trigger client_documents_protect_work_accident_owner before insert on public.client_documents
  for each row when (new.work_accident_case_id is not null)
  execute function public.protect_work_accident_document_owner();
revoke all on function public.protect_work_accident_document_owner() from public, anon, authenticated;

create function public.remove_work_accident_document_rows()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and
    (old.organization_id is distinct from public.current_organization_id() or not public.is_organization_owner()) then
    raise insufficient_privilege;
  end if;
  if exists (
    select 1 from storage.objects o
    where o.bucket_id = 'work-accident-statements'
      and starts_with(o.name, old.organization_id::text || '/' || old.client_id::text
        || '/work-accidents/' || old.id::text || '/statements/')
  ) or exists (
    select 1 from public.client_documents d
    join storage.objects o on o.bucket_id = 'documents'
      and starts_with(o.name, old.organization_id::text || '/' || old.client_id::text || '/' || d.id::text || '/')
    where d.work_accident_case_id = old.id
  ) then
    raise exception 'work_accident_storage_not_empty' using errcode = 'WAS02';
  end if;
  delete from public.document_signed_copies s
    using public.client_documents d
    where s.document_id = d.id and d.work_accident_case_id = old.id;
  delete from public.document_revisions r
    using public.client_documents d
    where r.document_id = d.id and d.work_accident_case_id = old.id;
  return old;
end;
$$;
create trigger work_accident_cases_remove_document_rows before delete on public.work_accident_cases
  for each row execute function public.remove_work_accident_document_rows();
revoke all on function public.remove_work_accident_document_rows() from public, anon, authenticated;

create function public.save_work_accident(
  p_client_id uuid, p_case_id uuid, p_changes jsonb, p_victims jsonb, p_expected_updated_at timestamptz
)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_case public.work_accident_cases;
  v_changes public.work_accident_cases;
  v_victim public.work_accident_victims;
  v_person jsonb;
  v_person_id uuid;
  v_returned_on date;
  v_kept uuid[] := '{}';
  v_omitted uuid[];
begin
  if p_case_id is null then
    v_changes := jsonb_populate_record(null::public.work_accident_cases, p_changes);
    insert into public.work_accident_cases (organization_id, client_id, kind, occurred_at,
      workplace_id, outside_company_name, outside_address, outside_county_code, exact_place, description,
      suggested_route, route_override, start, hours_worked, shifts_worked, unit_caen, ownership_form,
      scene_changed, minor_statements_taken, minor_dossier_requested, missing_person_court_ruled)
    values (public.current_organization_id(), p_client_id, v_changes.kind, v_changes.occurred_at,
      v_changes.workplace_id, v_changes.outside_company_name, v_changes.outside_address,
      v_changes.outside_county_code, v_changes.exact_place,
      v_changes.description, v_changes.suggested_route, v_changes.route_override, v_changes.start,
      v_changes.hours_worked, v_changes.shifts_worked, v_changes.unit_caen, v_changes.ownership_form,
      coalesce(v_changes.scene_changed, false), coalesce(v_changes.minor_statements_taken, false),
      coalesce(v_changes.minor_dossier_requested, false), coalesce(v_changes.missing_person_court_ruled, false))
    returning * into v_case;
  else
    select * into v_case from public.work_accident_cases where id = p_case_id and client_id = p_client_id for update;
    if not found then raise no_data_found; end if;
    if v_case.ending <> 'none' or v_case.deleting_at is not null then
      raise exception 'work_accident_closed' using errcode = 'WAC01';
    end if;
    if v_case.updated_at is distinct from p_expected_updated_at then
      raise exception 'work_accident_changed' using errcode = 'WAC05';
    end if;
    v_returned_on := v_case.dossier_returned_on;
    v_changes := jsonb_populate_record(v_case, p_changes);
    update public.work_accident_cases set
      kind = v_changes.kind, occurred_at = v_changes.occurred_at, workplace_id = v_changes.workplace_id,
      outside_company_name = v_changes.outside_company_name, outside_address = v_changes.outside_address,
      outside_county_code = v_changes.outside_county_code, exact_place = v_changes.exact_place,
      description = v_changes.description, suggested_route = v_changes.suggested_route,
      route_override = v_changes.route_override, hours_worked = v_changes.hours_worked, shifts_worked = v_changes.shifts_worked,
      unit_caen = v_changes.unit_caen, ownership_form = v_changes.ownership_form, scene_changed = v_changes.scene_changed,
      minor_statements_taken = v_changes.minor_statements_taken, minor_dossier_requested = v_changes.minor_dossier_requested,
      missing_person_court_ruled = v_changes.missing_person_court_ruled, investigation_ended_on = v_changes.investigation_ended_on,
      dossier_returned_on = v_changes.dossier_returned_on, itm_approval_received_on = v_changes.itm_approval_received_on,
      itm_report_received_on = v_changes.itm_report_received_on
    where id = v_case.id;
    if v_returned_on is distinct from v_changes.dossier_returned_on then
      update public.work_accident_steps set completed_at = null where case_id = v_case.id and step = 'dossier_rework';
    end if;
  end if;
  if p_victims is null then return v_case.id; end if;
  select array(select v.id from public.work_accident_victims v
    where v.case_id = v_case.id and not exists (
      select 1 from jsonb_array_elements(p_victims) as person
      where (person ->> 'id')::uuid = v.id
    )) into v_omitted;
  if exists (select 1 from public.work_accident_sendings where victim_id = any (v_omitted))
    or exists (select 1 from public.work_accident_statements where victim_id = any (v_omitted))
    or exists (select 1 from public.client_documents where work_accident_victim_id = any (v_omitted))
  then
    raise exception 'work_accident_victim_in_use' using errcode = 'WAC06';
  end if;
  delete from public.work_accident_victims where id = any (v_omitted);
  for v_person in select value from jsonb_array_elements(p_victims) loop
    v_victim := jsonb_populate_record(null::public.work_accident_victims, v_person);
    if v_victim.id is null then
      insert into public.work_accident_victims (organization_id, client_id, case_id, employee_id,
        outside_name, outside_cnp, outside_employer_name, consequence, registering_employer_name, worker_facts_override)
      values (v_case.organization_id, v_case.client_id, v_case.id, v_victim.employee_id,
        v_victim.outside_name, v_victim.outside_cnp, v_victim.outside_employer_name, v_victim.consequence,
        v_victim.registering_employer_name, coalesce(v_victim.worker_facts_override, '{}'))
      returning id into v_person_id;
    else
      update public.work_accident_victims set employee_id = v_victim.employee_id, outside_name = v_victim.outside_name,
        outside_cnp = v_victim.outside_cnp, outside_employer_name = v_victim.outside_employer_name,
        consequence = v_victim.consequence, registering_employer_name = v_victim.registering_employer_name,
        worker_facts_override = coalesce(v_victim.worker_facts_override, worker_facts_override)
      where id = v_victim.id and case_id = v_case.id returning id into v_person_id;
      if not found then raise no_data_found; end if;
    end if;
    if v_person_id = any (v_kept) then raise invalid_parameter_value; end if;
    v_kept := array_append(v_kept, v_person_id);
    if v_person ? 'periods' then
      delete from public.work_accident_incapacity_periods where victim_id = v_person_id;
      insert into public.work_accident_incapacity_periods (organization_id, client_id, case_id, victim_id, started_on, ended_on, outcome)
      select v_case.organization_id, v_case.client_id, v_case.id, v_person_id, p.started_on, p.ended_on, p.outcome
      from jsonb_populate_recordset(null::public.work_accident_incapacity_periods, v_person -> 'periods') as p;
    end if;
  end loop;
  return v_case.id;
end;
$$;

create function public.save_work_accident_step(
  p_client_id uuid, p_case_id uuid, p_expected_updated_at timestamptz, p_step public.work_accident_step_key,
  p_victim_id uuid, p_completed_at timestamptz, p_note text, p_extended_due_on date
)
returns void language plpgsql set search_path = '' as $$
declare
  v_case public.work_accident_cases;
begin
  select * into v_case from public.work_accident_cases where id = p_case_id and client_id = p_client_id for update;
  if not found then raise no_data_found; end if;
  if v_case.updated_at is distinct from p_expected_updated_at then
    raise exception 'work_accident_changed' using errcode = 'WAC05';
  end if;
  insert into public.work_accident_steps (organization_id, client_id, case_id, step, victim_id, completed_at, note, extended_due_on)
  values (v_case.organization_id, p_client_id, p_case_id, p_step, p_victim_id, p_completed_at, p_note, p_extended_due_on)
  on conflict (case_id, step, victim_id) do update set
    completed_at = excluded.completed_at, note = excluded.note, extended_due_on = excluded.extended_due_on;
end;
$$;

create function public.add_work_accident_sending(
  p_client_id uuid, p_case_id uuid, p_expected_updated_at timestamptz, p_sending jsonb, p_evidence_file_ids uuid[]
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_case public.work_accident_cases;
  v_sending public.work_accident_sendings;
  v_sending_id uuid;
begin
  select * into v_case from public.work_accident_cases
    where id = p_case_id and client_id = p_client_id
      and (organization_id = (select public.current_organization_id()) or (select auth.role()) = 'service_role')
    for update;
  if not found then raise no_data_found; end if;
  if v_case.updated_at is distinct from p_expected_updated_at then
    raise exception 'work_accident_changed' using errcode = 'WAC05';
  end if;
  v_sending := jsonb_populate_record(null::public.work_accident_sendings, p_sending);
  insert into public.work_accident_sendings (organization_id, client_id, case_id, step, victim_id, sent_on,
    recipient, channel, registration_number, answer, answer_note)
  values (v_case.organization_id, p_client_id, p_case_id, v_sending.step, v_sending.victim_id, v_sending.sent_on,
    v_sending.recipient, v_sending.channel, v_sending.registration_number, v_sending.answer, v_sending.answer_note)
  returning id into v_sending_id;
  if exists (
    select 1 from unnest(p_evidence_file_ids) as f(id)
    where not exists (select 1 from public.work_accident_evidence_files where id = f.id and case_id = p_case_id)
  ) then raise exception 'work_accident_evidence_unavailable' using errcode = 'WAC04'; end if;
  insert into public.work_accident_sending_files (organization_id, client_id, case_id, sending_id, evidence_file_id)
  select distinct v_case.organization_id, p_client_id, p_case_id, v_sending_id, f.id
  from unnest(p_evidence_file_ids) as f(id);
  return v_sending_id;
end;
$$;

create function public.prepare_work_accident_delete(p_client_id uuid, p_case_id uuid)
returns setof public.work_accident_evidence_files language plpgsql set search_path = '' as $$
declare
  v_case public.work_accident_cases;
begin
  if (select auth.uid()) is not null and not (select public.is_organization_owner()) then
    raise insufficient_privilege;
  end if;
  select * into v_case from public.work_accident_cases
    where id = p_case_id and client_id = p_client_id for update;
  if not found then raise no_data_found; end if;
  if v_case.deleting_at is null then
    update public.work_accident_cases set deleting_at = now() where id = v_case.id;
  end if;
  update public.work_accident_evidence_files set deleting_at = now()
    where case_id = v_case.id and deleting_at is null;
  return query select * from public.work_accident_evidence_files where case_id = v_case.id;
end;
$$;

create function public.replace_work_accident_commission(
  p_client_id uuid, p_case_id uuid, p_expected_updated_at timestamptz, p_members jsonb
)
returns void language plpgsql set search_path = '' as $$
declare
  v_case public.work_accident_cases;
begin
  select * into v_case from public.work_accident_cases
    where id = p_case_id and client_id = p_client_id for update;
  if not found or v_case.deleting_at is not null then raise no_data_found; end if;
  if v_case.ending <> 'none' then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  if v_case.updated_at is distinct from p_expected_updated_at then
    raise exception 'work_accident_changed' using errcode = 'WAC05';
  end if;
  if jsonb_typeof(p_members) is distinct from 'array' or (
    select count(*) from jsonb_array_elements(p_members) m where m ->> 'role' = 'chair'
  ) > 1 then
    raise invalid_parameter_value;
  end if;
  update public.work_accident_cases set updated_at = clock_timestamp() where id = v_case.id;
  delete from public.work_accident_commission_members where case_id = v_case.id;
  insert into public.work_accident_commission_members
    (organization_id, client_id, case_id, user_id, name, job_title, role, sort_order)
  select v_case.organization_id, v_case.client_id, v_case.id,
    (m.value ->> 'user_id')::uuid, m.value ->> 'name', m.value ->> 'job_title',
    (m.value ->> 'role')::public.work_accident_commission_role, (m.ordinality - 1)::integer
  from jsonb_array_elements(p_members) with ordinality as m(value, ordinality);
end;
$$;

revoke all on function public.save_work_accident(uuid, uuid, jsonb, jsonb, timestamptz),
  public.save_work_accident_step(uuid, uuid, timestamptz, public.work_accident_step_key, uuid, timestamptz, text, date),
  public.add_work_accident_sending(uuid, uuid, timestamptz, jsonb, uuid[]),
  public.prepare_work_accident_delete(uuid, uuid),
  public.replace_work_accident_commission(uuid, uuid, timestamptz, jsonb),
  public.is_work_accident_commission_member(uuid, uuid) from public, anon;
grant execute on function public.save_work_accident(uuid, uuid, jsonb, jsonb, timestamptz),
  public.save_work_accident_step(uuid, uuid, timestamptz, public.work_accident_step_key, uuid, timestamptz, text, date),
  public.add_work_accident_sending(uuid, uuid, timestamptz, jsonb, uuid[]),
  public.prepare_work_accident_delete(uuid, uuid),
  public.replace_work_accident_commission(uuid, uuid, timestamptz, jsonb),
  public.is_work_accident_commission_member(uuid, uuid) to authenticated, service_role;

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
