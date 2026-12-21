-- Per-client bulk document update and issue jobs, processed sequentially in pack order through
-- the regeneration queue so own instructions regenerate before training themes and the half-yearly
-- evaluation report runs last.

create table public.client_document_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  client_id uuid not null references public.clients (id) on delete cascade,
  document_set text not null
    constraint client_document_jobs_set_check check (document_set in ('occupational_safety', 'fire_safety')),
  action text not null
    constraint client_document_jobs_action_check check (action in ('update', 'issue')),
  section_id text
    constraint client_document_jobs_section_format check (section_id is null or section_id ~ '^[a-z][a-z0-9-]{0,59}$'),
  requested_by uuid references auth.users (id) on delete set null,
  requested_at timestamptz not null default now(),
  total_count integer not null
    constraint client_document_jobs_total_count_positive check (total_count >= 1),
  done_count integer not null default 0,
  skipped_count integer not null default 0,
  failed_count integer not null default 0,
  finished_at timestamptz,
  constraint client_document_jobs_counts_range check (
    done_count >= 0 and skipped_count >= 0 and failed_count >= 0
    and done_count + skipped_count + failed_count <= total_count
  ),
  constraint client_document_jobs_finished_when_counted check (
    (finished_at is not null) = (done_count + skipped_count + failed_count = total_count)
  )
);

create unique index client_document_jobs_one_running_key
  on public.client_document_jobs (client_id, document_set) where finished_at is null;
create index client_document_jobs_client_set_idx
  on public.client_document_jobs (client_id, document_set, requested_at desc);
create index client_document_jobs_organization_idx
  on public.client_document_jobs (organization_id, requested_at desc);

create table public.client_document_job_items (
  job_id uuid not null references public.client_document_jobs (id) on delete cascade,
  document_id uuid not null references public.client_documents (id) on delete cascade,
  position integer not null
    constraint client_document_job_items_position_positive check (position >= 1),
  expected_revision_id uuid,
  type_key text not null,
  title text not null,
  status text not null default 'queued'
    constraint client_document_job_items_status_check check (status in ('queued', 'done', 'skipped', 'failed')),
  reason text
    constraint client_document_job_items_reason_check check (
      reason is null or reason in (
        'unfilled_text',
        'edited_draft',
        'missing_data',
        'not_applicable',
        'stale_draft',
        'no_draft',
        'client_archived',
        'pdf_unavailable',
        'failed'
      )
    ),
  detail text
    constraint client_document_job_items_detail_length check (detail is null or char_length(detail) between 1 and 1000),
  missing text[]
    constraint client_document_job_items_missing_when_failed check (
      missing is null or (status in ('failed', 'skipped') and cardinality(missing) >= 1)
    ),
  next_enqueued_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (job_id, document_id),
  unique (job_id, position)
);

create index client_document_job_items_document_idx
  on public.client_document_job_items (document_id);

comment on table public.client_document_jobs is
  'A bulk update or bulk issue run on one documentation set of a client, processed sequentially through a queue.';
comment on table public.client_document_job_items is
  'One document in a client document job, ordered by position, and what became of it.';

-- An unfinished job of the same client and set older than an hour is closed first, its waiting
-- documents failed, so a dropped message never locks the set indefinitely. One still running
-- raises unique_violation (23505).
create function public.start_client_document_job(
  p_organization_id uuid,
  p_client_id uuid,
  p_document_set text,
  p_action text,
  p_requested_by uuid,
  p_document_ids uuid[],
  p_expected_revision_ids uuid[],
  p_section_id text default null
)
returns public.client_document_jobs
language plpgsql
set search_path = ''
as $$
declare
  v_stale uuid;
  v_job public.client_document_jobs;
  v_count integer;
begin
  if p_document_ids is null or cardinality(p_document_ids) = 0 then
    raise exception 'At least one document is required.' using errcode = '22023';
  end if;
  if p_expected_revision_ids is null
    or cardinality(p_expected_revision_ids) <> cardinality(p_document_ids)
  then
    raise exception 'Expected revision ids must align with document ids.' using errcode = '22023';
  end if;

  select j.id into v_stale
  from public.client_document_jobs j
  where j.client_id = p_client_id
    and j.document_set = p_document_set
    and j.finished_at is null
    and j.requested_at < now() - interval '1 hour'
  for update;
  if found then
    with failed as (
      update public.client_document_job_items
      set status = 'failed',
          reason = 'failed',
          detail = 'Operațiunea nu s-a încheiat într-o oră.',
          updated_at = now()
      where job_id = v_stale and status = 'queued'
      returning 1
    )
    update public.client_document_jobs
    set failed_count = failed_count + (select count(*) from failed),
        finished_at = now()
    where id = v_stale;
  end if;

  select count(*) into v_count
  from (
    select distinct on (d.id) d.id
    from unnest(p_document_ids) with ordinality as u(document_id, ord)
    join public.client_documents d
      on d.id = u.document_id
     and d.organization_id = p_organization_id
     and d.client_id = p_client_id
  ) as matched;

  if v_count = 0 then
    raise exception 'No matching documents for this client.' using errcode = '22023';
  end if;

  insert into public.client_document_jobs (
    organization_id,
    client_id,
    document_set,
    action,
    section_id,
    requested_by,
    total_count
  )
  values (
    p_organization_id,
    p_client_id,
    p_document_set,
    p_action,
    p_section_id,
    p_requested_by,
    v_count
  )
  returning * into v_job;

  insert into public.client_document_job_items (
    job_id,
    document_id,
    position,
    expected_revision_id,
    type_key,
    title
  )
  select
    v_job.id,
    ordered.document_id,
    row_number() over (order by ordered.ord),
    ordered.expected_revision_id,
    ordered.type_key,
    ordered.title
  from (
    select distinct on (d.id)
      d.id as document_id,
      u.ord,
      p_expected_revision_ids[u.ord] as expected_revision_id,
      d.type_key,
      d.title
    from unnest(p_document_ids) with ordinality as u(document_id, ord)
    join public.client_documents d
      on d.id = u.document_id
     and d.organization_id = p_organization_id
     and d.client_id = p_client_id
    order by d.id, u.ord
  ) as ordered;

  return v_job;
end;
$$;

-- Records one item once and returns the next queued document id in position order, or null when
-- the job finishes or the item was already recorded.
create function public.record_client_document_job_item(
  p_job_id uuid,
  p_document_id uuid,
  p_status text,
  p_reason text default null,
  p_detail text default null,
  p_missing text[] default null
)
returns table (recorded boolean, next_document_id uuid)
language plpgsql
set search_path = ''
as $$
declare
  v_next uuid;
begin
  if p_status not in ('done', 'skipped', 'failed') then
    raise exception 'An item ends done, skipped or failed.' using errcode = '22023';
  end if;

  update public.client_document_job_items
  set status = p_status,
      reason = p_reason,
      detail = p_detail,
      missing = p_missing,
      updated_at = now()
  where job_id = p_job_id and document_id = p_document_id and status = 'queued';
  if not found then
    return query select false, null::uuid;
    return;
  end if;

  update public.client_document_jobs
  set done_count = done_count + (p_status = 'done')::integer,
      skipped_count = skipped_count + (p_status = 'skipped')::integer,
      failed_count = failed_count + (p_status = 'failed')::integer,
      finished_at = case
        when done_count + skipped_count + failed_count + 1 = total_count then now()
      end
  where id = p_job_id;

  select i.document_id into v_next
  from public.client_document_job_items i
  where i.job_id = p_job_id and i.status = 'queued'
  order by i.position
  limit 1;

  if v_next is null then
    update public.client_document_job_items
    set next_enqueued_at = now()
    where job_id = p_job_id and document_id = p_document_id;
  end if;

  return query select true, v_next;
end;
$$;

revoke all on function public.start_client_document_job(uuid, uuid, text, text, uuid, uuid[], uuid[], text) from public, anon, authenticated;
revoke all on function public.record_client_document_job_item(uuid, uuid, text, text, text, text[]) from public, anon, authenticated;
grant execute on function public.start_client_document_job(uuid, uuid, text, text, uuid, uuid[], uuid[], text) to service_role;
grant execute on function public.record_client_document_job_item(uuid, uuid, text, text, text, text[]) to service_role;

alter table public.client_document_jobs enable row level security;
alter table public.client_document_job_items enable row level security;

revoke all on table public.client_document_jobs from anon;
revoke all on table public.client_document_job_items from anon;

revoke insert, update, delete, truncate on table public.client_document_jobs from authenticated;
revoke insert, update, delete, truncate on table public.client_document_job_items from authenticated;

create policy "members read their client document jobs"
  on public.client_document_jobs for select to authenticated
  using (organization_id = (select public.current_organization_id()));

create policy "members read the items of their client document jobs"
  on public.client_document_job_items for select to authenticated
  using (exists (select 1 from public.client_document_jobs j where j.id = client_document_job_items.job_id));
