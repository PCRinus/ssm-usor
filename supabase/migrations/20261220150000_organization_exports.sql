create type public.organization_export_state as enum ('preparing', 'ready', 'failed', 'expired');
create type public.organization_export_part_state as enum ('pending', 'done');
create type public.organization_export_slice_kind as enum (
  'client',
  'library',
  'itm_reports',
  'invoices',
  'offers'
);

create table public.organization_exports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kinds text[] not null constraint organization_exports_kinds_valid check (
    cardinality(kinds) between 1 and 9
    and kinds <@ array[
      'client_documentation',
      'employees',
      'uploaded_files',
      'work_accidents',
      'itm_reports',
      'library',
      'evacuation_plans',
      'invoices',
      'offers'
    ]::text[]
  ),
  include_archived boolean not null default false,
  requested_by uuid references auth.users (id) on delete set null,
  requested_at timestamptz not null default now(),
  state public.organization_export_state not null default 'preparing',
  join_started_at timestamptz,
  join_lease_holder text constraint organization_exports_join_lease_holder_length check (
    char_length(btrim(join_lease_holder)) between 1 and 100
  ),
  join_lease_heartbeat_at timestamptz,
  cuprins text,
  upload_url text,
  ready_at timestamptz,
  expires_at timestamptz,
  size_bytes bigint constraint organization_exports_size_bytes_nonnegative check (size_bytes >= 0),
  storage_path text,
  failed_at timestamptz,
  last_progressed_at timestamptz not null default now(),
  watchdog_resent_at timestamptz,
  file_deleted_at timestamptz,
  swept_at timestamptz,
  unique (id, organization_id),
  constraint organization_exports_join_lease_pair check (
    (join_lease_holder is null) = (join_lease_heartbeat_at is null)
  ),
  constraint organization_exports_ready_fields check (
    state <> 'ready'
    or (ready_at is not null and expires_at is not null and size_bytes is not null and storage_path is not null)
  ),
  constraint organization_exports_failed_at_required check (
    state <> 'failed' or failed_at is not null
  )
);

create unique index organization_exports_one_preparing_idx
  on public.organization_exports (organization_id)
  where state = 'preparing';

create unique index organization_exports_one_ready_idx
  on public.organization_exports (organization_id)
  where state = 'ready';

create index organization_exports_organization_requested_idx
  on public.organization_exports (organization_id, requested_at desc, id desc);

create index organization_exports_preparing_idx
  on public.organization_exports (requested_at)
  where state = 'preparing';

create index organization_exports_ready_expires_idx
  on public.organization_exports (expires_at, id)
  where state = 'ready';

create index organization_exports_unswept_idx
  on public.organization_exports (requested_at, id)
  where state <> 'preparing' and swept_at is null;

create index organization_exports_unremoved_files_idx
  on public.organization_exports (requested_at, id)
  where state = 'expired' and storage_path is not null and file_deleted_at is null;

create table public.organization_export_parts (
  id uuid primary key default gen_random_uuid(),
  export_id uuid not null,
  organization_id uuid not null,
  slice_kind public.organization_export_slice_kind not null,
  -- Not a foreign key to clients: deleting an archived client must not be blocked by an old export.
  client_id uuid,
  folder_name text,
  part_order integer not null constraint organization_export_parts_order_nonnegative check (part_order >= 0),
  state public.organization_export_part_state not null default 'pending',
  attempt_id text,
  chunks jsonb not null default '[]' constraint organization_export_parts_chunks_array check (jsonb_typeof(chunks) = 'array'),
  entries jsonb not null default '[]' constraint organization_export_parts_entries_array check (jsonb_typeof(entries) = 'array'),
  omissions jsonb not null default '[]' constraint organization_export_parts_omissions_array check (jsonb_typeof(omissions) = 'array'),
  created_at timestamptz not null default now(),
  constraint organization_export_parts_export foreign key (export_id, organization_id)
    references public.organization_exports (id, organization_id) on delete cascade,
  constraint organization_export_parts_client_slice check ((slice_kind = 'client') = (client_id is not null)),
  unique (export_id, part_order)
);

create index organization_export_parts_export_state_idx
  on public.organization_export_parts (export_id, state, part_order);

alter table public.organization_exports enable row level security;
revoke all on table public.organization_exports from public, anon, authenticated;
grant select (
  id,
  organization_id,
  kinds,
  include_archived,
  requested_by,
  requested_at,
  state,
  ready_at,
  expires_at,
  size_bytes
) on table public.organization_exports to authenticated;
grant all on table public.organization_exports to service_role;

create policy "owners read their organization's exports"
  on public.organization_exports for select to authenticated
  using (
    organization_id = (select public.current_organization_id())
    and (select public.is_organization_owner())
  );

alter table public.organization_export_parts enable row level security;
revoke all on table public.organization_export_parts from public, anon, authenticated;
grant all on table public.organization_export_parts to service_role;

-- Inserts only (ADR 029): updates come from queue workers and jobs, so auditing them would flood
-- the log with join heartbeats and expiry transitions.
create trigger audit_insert after insert on public.organization_exports
  referencing new table as new_rows for each statement
  execute function audit.record_changes('id', 'kinds');

-- Private bucket with no policies: only the API reaches it with the secret key, so expiry,
-- owner and impersonation checks cannot be bypassed.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('organization-exports', 'organization-exports', false, 5368709120, null);

-- Global Storage limit rises to 5 GiB for organization exports, so this bucket sets its own cap.
update storage.buckets
set file_size_limit = 26214400, allowed_mime_types = null
where id = 'work-accident-statements';

-- Atomic creation of the export and its planned slices so a partial failure cannot leave a
-- preparing row without parts.
create function public.create_organization_export(
  p_organization_id uuid,
  p_kinds text[],
  p_include_archived boolean,
  p_requested_by uuid,
  p_parts jsonb
)
returns table (
  export_id uuid,
  requested_at timestamptz,
  part_ids uuid[]
)
language plpgsql
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_empty boolean;
  v_export_id uuid;
  v_requested_at timestamptz;
  v_part_ids uuid[] := '{}'::uuid[];
begin
  if jsonb_typeof(p_parts) is distinct from 'array' then
    raise invalid_parameter_value using message = 'p_parts must be a JSON array.';
  end if;

  v_empty := jsonb_array_length(p_parts) = 0;

  insert into public.organization_exports (
    organization_id,
    kinds,
    include_archived,
    requested_by,
    state,
    join_started_at,
    last_progressed_at
  )
  values (
    p_organization_id,
    p_kinds,
    p_include_archived,
    p_requested_by,
    'preparing',
    case when v_empty then v_now else null end,
    v_now
  )
  returning id, organization_exports.requested_at into v_export_id, v_requested_at;

  if not v_empty then
    with inserted as (
      insert into public.organization_export_parts (
        export_id,
        organization_id,
        slice_kind,
        client_id,
        folder_name,
        part_order
      )
      select
        v_export_id,
        p_organization_id,
        (elem ->> 'slice_kind')::public.organization_export_slice_kind,
        nullif(elem ->> 'client_id', '')::uuid,
        elem ->> 'folder_name',
        (elem ->> 'part_order')::integer
      from jsonb_array_elements(p_parts) as elem
      returning id, part_order
    )
    select coalesce(array_agg(i.id order by i.part_order), '{}'::uuid[])
    into v_part_ids
    from inserted i;
  end if;

  return query select v_export_id, v_requested_at, v_part_ids;
end;
$$;

revoke all on function public.create_organization_export(uuid, text[], boolean, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_organization_export(uuid, text[], boolean, uuid, jsonb)
  to service_role;

-- Atomically expires any prior ready archive of the same organization when the replacement
-- finishes, so a failed replacement never leaves the organization without its previous archive.
create function public.finalize_organization_export(
  p_export_id uuid,
  p_lease_holder text,
  p_storage_path text,
  p_size_bytes bigint,
  p_ready_at timestamptz,
  p_expires_at timestamptz
)
returns table (
  id uuid,
  organization_id uuid,
  requested_by uuid,
  kinds text[],
  include_archived boolean,
  ready_at timestamptz,
  expires_at timestamptz,
  size_bytes bigint,
  replaced_export_id uuid,
  replaced_storage_path text
)
language plpgsql
set search_path = ''
as $$
declare
  v_export public.organization_exports;
  v_replaced_id uuid;
  v_replaced_path text;
begin
  if p_lease_holder is null then
    return;
  end if;

  select e.* into v_export
  from public.organization_exports e
  where e.id = p_export_id
  for update;
  if not found
    or v_export.state is distinct from 'preparing'
    or v_export.join_lease_holder is distinct from p_lease_holder then
    return;
  end if;

  update public.organization_exports e
  set state = 'expired'
  where e.organization_id = v_export.organization_id
    and e.state = 'ready'
    and e.id <> p_export_id
  returning e.id, e.storage_path into v_replaced_id, v_replaced_path;

  update public.organization_exports e
  set state = 'ready',
      ready_at = p_ready_at,
      expires_at = p_expires_at,
      size_bytes = p_size_bytes,
      storage_path = p_storage_path,
      last_progressed_at = p_ready_at,
      join_lease_holder = null,
      join_lease_heartbeat_at = null
  where e.id = p_export_id;

  return query select
    v_export.id,
    v_export.organization_id,
    v_export.requested_by,
    v_export.kinds,
    v_export.include_archived,
    p_ready_at,
    p_expires_at,
    p_size_bytes,
    v_replaced_id,
    v_replaced_path;
end;
$$;

revoke all on function public.finalize_organization_export(uuid, text, text, bigint, timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function public.finalize_organization_export(uuid, text, text, bigint, timestamptz, timestamptz)
  to service_role;

-- Locking the parent export row serializes concurrent slice completions so join_started_at is set once.
create function public.complete_organization_export_part(
  p_part_id uuid,
  p_chunks jsonb,
  p_entries jsonb,
  p_omissions jsonb default '[]'::jsonb,
  p_attempt_id text default null
)
returns table (
  recorded boolean,
  start_join boolean,
  export_id uuid
)
language plpgsql
set search_path = ''
as $$
declare
  v_export_id uuid;
  v_export public.organization_exports;
  v_part public.organization_export_parts;
  v_start_join boolean := false;
  v_now timestamptz := now();
begin
  if jsonb_typeof(p_chunks) is distinct from 'array' then
    raise invalid_parameter_value using message = 'p_chunks must be a JSON array.';
  end if;
  if jsonb_typeof(p_entries) is distinct from 'array' then
    raise invalid_parameter_value using message = 'p_entries must be a JSON array.';
  end if;
  if jsonb_typeof(coalesce(p_omissions, '[]'::jsonb)) is distinct from 'array' then
    raise invalid_parameter_value using message = 'p_omissions must be a JSON array.';
  end if;

  select p.export_id into v_export_id
  from public.organization_export_parts p
  where p.id = p_part_id;
  if not found then
    return query select false, false, null::uuid;
    return;
  end if;

  select e.* into v_export
  from public.organization_exports e
  where e.id = v_export_id
  for update;
  if not found then
    return query select false, false, v_export_id;
    return;
  end if;

  select p.* into v_part
  from public.organization_export_parts p
  where p.id = p_part_id
  for update;
  if not found then
    return query select false, false, v_export_id;
    return;
  end if;

  if v_export.state is distinct from 'preparing' or v_part.state is distinct from 'pending' then
    return query select false, false, v_export.id;
    return;
  end if;

  update public.organization_export_parts
  set state = 'done',
      chunks = p_chunks,
      entries = p_entries,
      omissions = coalesce(p_omissions, '[]'::jsonb),
      attempt_id = coalesce(p_attempt_id, attempt_id)
  where id = p_part_id;

  update public.organization_exports
  set last_progressed_at = v_now
  where id = v_export.id;

  if v_export.join_started_at is null and not exists (
    select 1
    from public.organization_export_parts p
    where p.export_id = v_export.id and p.state = 'pending'
  ) then
    update public.organization_exports
    set join_started_at = v_now,
        last_progressed_at = v_now
    where id = v_export.id and join_started_at is null;
    v_start_join := true;
  end if;

  return query select true, v_start_join, v_export.id;
end;
$$;

revoke all on function public.complete_organization_export_part(uuid, jsonb, jsonb, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.complete_organization_export_part(uuid, jsonb, jsonb, jsonb, text)
  to service_role;

-- Guards the preparing -> failed transition in one statement so a stale dead-letter or watchdog
-- failure cannot overrule a slice or join that progressed meanwhile.
create function public.fail_organization_export(
  p_export_id uuid,
  p_pending_part_id uuid default null,
  p_expected_lease_holder text default null,
  p_max_last_progressed_at timestamptz default null
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_export public.organization_exports%rowtype;
begin
  -- Locks the export before reading the part, in complete_organization_export_part's
  -- order, so a slice recorded concurrently is seen here rather than overruled.
  select e.* into v_export
  from public.organization_exports e
  where e.id = p_export_id
  for update;

  if not found or v_export.state <> 'preparing' then
    return false;
  end if;

  if p_pending_part_id is not null and not exists (
    select 1
    from public.organization_export_parts p
    where p.id = p_pending_part_id
      and p.export_id = p_export_id
      and p.state = 'pending'
  ) then
    return false;
  end if;

  if p_expected_lease_holder is not null
    and v_export.join_lease_holder is not null
    and v_export.join_lease_holder <> p_expected_lease_holder
    and v_export.join_lease_heartbeat_at > v_now - interval '2 minutes' then
    return false;
  end if;

  if p_max_last_progressed_at is not null
    and v_export.last_progressed_at > p_max_last_progressed_at then
    return false;
  end if;

  update public.organization_exports
  set state = 'failed',
      failed_at = v_now
  where id = p_export_id;

  return true;
end;
$$;

revoke all on function public.fail_organization_export(uuid, uuid, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.fail_organization_export(uuid, uuid, text, timestamptz)
  to service_role;
