create type public.work_accident_commission_role as enum ('chair', 'member');
create type public.work_accident_statement_role as enum ('victim', 'witness', 'other', 'medical_declaration');
create type public.work_accident_statement_state as enum ('requested', 'signed', 'in_dossier', 'on_paper', 'voided');
create type public.work_accident_id_document_type as enum ('ci', 'passport', 'residence_permit');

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

do $$
declare
  v_table text;
begin
  foreach v_table in array array['work_accident_commission_members', 'work_accident_statements']
  loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from public, anon, authenticated', v_table);
    execute format('grant select, insert, delete on public.%I to authenticated', v_table);
    execute format('grant all on public.%I to service_role', v_table);
    execute format('create policy members_read on public.%I for select to authenticated using (organization_id = (select public.current_organization_id()))', v_table);
    execute format('create policy members_insert on public.%I for insert to authenticated with check (organization_id = (select public.current_organization_id()))', v_table);
    execute format('create policy members_update on public.%I for update to authenticated using (organization_id = (select public.current_organization_id())) with check (organization_id = (select public.current_organization_id()))', v_table);
    execute format('create policy members_delete on public.%I for delete to authenticated using (organization_id = (select public.current_organization_id()))', v_table);
    execute format('create trigger archived_client before insert or update or delete on public.%I for each row execute function public.protect_rows_of_archived_client()', v_table);
    execute format('create trigger audit_insert after insert on public.%I referencing new table as new_rows for each statement execute function audit.record_changes(''id'')', v_table);
    execute format('create trigger audit_update after update on public.%I referencing old table as old_rows new table as new_rows for each statement execute function audit.record_changes(''id'')', v_table);
    execute format('create trigger audit_delete after delete on public.%I referencing old table as old_rows for each statement execute function audit.record_changes(''id'')', v_table);
  end loop;
end;
$$;

grant update (user_id, name, job_title, role, sort_order) on public.work_accident_commission_members to authenticated;
grant update (state, signed_at, filed_at, filed_by, voided_at, voided_by, void_reason,
  parent_one_first_name, parent_two_first_name, id_document_type, id_document_series, id_document_number,
  id_document_issuer, id_document_issued_on, missing_worker_fields, statement_text,
  id_photo_path, signed_pdf_path, signature_evidence_path, typed_copy_path, paper_original_path,
  id_photo_deleted_at) on public.work_accident_statements to authenticated;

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

create function public.replace_work_accident_commission(p_client_id uuid, p_case_id uuid, p_members jsonb)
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

create function public.is_work_accident_commission_member(p_case_id uuid, p_user_id uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.work_accident_commission_members c
    join public.organization_members m on m.user_id = c.user_id and m.organization_id = c.organization_id
    where c.case_id = p_case_id and c.user_id = p_user_id
  );
$$;

revoke all on function public.check_work_accident_commission_member() from public, anon, authenticated;
revoke all on function public.replace_work_accident_commission(uuid, uuid, jsonb),
  public.is_work_accident_commission_member(uuid, uuid) from public, anon;
grant execute on function public.replace_work_accident_commission(uuid, uuid, jsonb),
  public.is_work_accident_commission_member(uuid, uuid) to authenticated, service_role;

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
