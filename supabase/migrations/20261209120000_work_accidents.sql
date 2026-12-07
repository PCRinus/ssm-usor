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
  exact_place text check (char_length(btrim(exact_place)) between 1 and 500),
  description text not null check (char_length(btrim(description)) between 1 and 10000),
  suggested_route public.work_accident_route not null,
  route_override public.work_accident_route check (route_override = 'itm'),
  start public.work_accident_start not null,
  ending public.work_accident_ending not null default 'none',
  closed_at timestamptz,
  reopenable boolean not null default true,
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
    references public.work_accident_victims (id, case_id) deferrable initially deferred,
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
    if old.ending <> 'none' and new.ending = 'none' and not old.reopenable then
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
  foreach v_table in array array['work_accident_cases', 'work_accident_victims', 'work_accident_incapacity_periods',
    'work_accident_steps', 'work_accident_sendings', 'work_accident_evidence_files', 'work_accident_sending_files']
  loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from public, anon, authenticated', v_table);
    execute format('grant select, insert on public.%I to authenticated', v_table);
    execute format('grant all on public.%I to service_role', v_table);
    execute format('create policy members_read on public.%I for select to authenticated using (organization_id = (select public.current_organization_id()))', v_table);
    execute format('create policy members_insert on public.%I for insert to authenticated with check (organization_id = (select public.current_organization_id()))', v_table);
    execute format('create policy members_update on public.%I for update to authenticated using (organization_id = (select public.current_organization_id())) with check (organization_id = (select public.current_organization_id()))', v_table);
    execute format('create trigger archived_client before insert or update or delete on public.%I for each row execute function public.protect_rows_of_archived_client()', v_table);
    if v_table <> 'work_accident_cases' then
      execute format('create trigger touch_open_case before insert or update or delete on public.%I for each row execute function public.touch_open_work_accident()', v_table);
      if v_table not in ('work_accident_sendings', 'work_accident_sending_files') then
        execute format('create policy members_delete on public.%I for delete to authenticated using (organization_id = (select public.current_organization_id()))', v_table);
        execute format('grant delete on public.%I to authenticated', v_table);
      end if;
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
grant update (kind, occurred_at, workplace_id, outside_company_name, outside_address, exact_place,
  description, suggested_route, route_override, hours_worked, shifts_worked, unit_caen,
  ownership_form, scene_changed, minor_statements_taken, minor_dossier_requested, missing_person_court_ruled,
  investigation_ended_on, dossier_returned_on, itm_approval_received_on, itm_report_received_on,
  ending, closed_at, updated_at, deleting_at) on public.work_accident_cases to authenticated;
grant update (employee_id, outside_name, outside_cnp, outside_employer_name, consequence,
  registering_employer_name, worker_facts_override) on public.work_accident_victims to authenticated;
grant update (completed_at, note, extended_due_on) on public.work_accident_steps to authenticated;
grant update (ready_at, deleting_at) on public.work_accident_evidence_files to authenticated;
revoke insert on public.work_accident_cases, public.work_accident_evidence_files from authenticated;
grant insert (id, organization_id, client_id, kind, occurred_at, workplace_id, outside_company_name,
  outside_address, exact_place, description, suggested_route, route_override, start, hours_worked,
  shifts_worked, unit_caen, ownership_form, scene_changed, minor_statements_taken, minor_dossier_requested,
  missing_person_court_ruled) on public.work_accident_cases to authenticated;
grant insert (id, organization_id, client_id, case_id, replaces_id, original_file_name, explanation,
  mime_type, sha256, size_bytes) on public.work_accident_evidence_files to authenticated;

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
begin
  if p_case_id is null then
    v_changes := jsonb_populate_record(null::public.work_accident_cases, p_changes);
    insert into public.work_accident_cases (organization_id, client_id, kind, occurred_at,
      workplace_id, outside_company_name, outside_address, exact_place, description,
      suggested_route, route_override, start, hours_worked, shifts_worked, unit_caen, ownership_form,
      scene_changed, minor_statements_taken, minor_dossier_requested, missing_person_court_ruled)
    values (public.current_organization_id(), p_client_id, v_changes.kind, v_changes.occurred_at,
      v_changes.workplace_id, v_changes.outside_company_name, v_changes.outside_address, v_changes.exact_place,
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
      exact_place = v_changes.exact_place, description = v_changes.description, suggested_route = v_changes.suggested_route,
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
  delete from public.work_accident_victims
    where case_id = v_case.id and id not in (
      select (value ->> 'id')::uuid from jsonb_array_elements(p_victims) where value ? 'id'
    );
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
returns uuid language plpgsql set search_path = '' as $$
declare
  v_case public.work_accident_cases;
  v_sending public.work_accident_sendings;
  v_sending_id uuid;
begin
  select * into v_case from public.work_accident_cases where id = p_case_id and client_id = p_client_id for update;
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
begin
  update public.work_accident_cases set deleting_at = coalesce(deleting_at, now())
    where id = p_case_id and client_id = p_client_id;
  if not found then raise no_data_found; end if;
  return query update public.work_accident_evidence_files set deleting_at = coalesce(deleting_at, now())
    where case_id = p_case_id and client_id = p_client_id returning *;
end;
$$;

revoke all on function public.save_work_accident(uuid, uuid, jsonb, jsonb, timestamptz),
  public.save_work_accident_step(uuid, uuid, timestamptz, public.work_accident_step_key, uuid, timestamptz, text, date),
  public.add_work_accident_sending(uuid, uuid, timestamptz, jsonb, uuid[]),
  public.prepare_work_accident_delete(uuid, uuid) from public, anon;
grant execute on function public.save_work_accident(uuid, uuid, jsonb, jsonb, timestamptz),
  public.save_work_accident_step(uuid, uuid, timestamptz, public.work_accident_step_key, uuid, timestamptz, text, date),
  public.add_work_accident_sending(uuid, uuid, timestamptz, jsonb, uuid[]),
  public.prepare_work_accident_delete(uuid, uuid) to authenticated, service_role;
