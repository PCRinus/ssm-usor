-- Background bulk updates, editor saves, and issuing stage new draft DOCX and issued PDF files
-- at unique paths so concurrent saves or losing races never overwrite live or issued bytes.
alter table public.document_revisions
  drop constraint if exists document_revisions_pdf_path_matches_docx,
  add constraint document_revisions_pdf_path_matches_docx
    check (
      pdf_path is null
      or docx_path is null
      or pdf_path = regexp_replace(docx_path, '\.docx$', '.pdf')
      or pdf_path ~ (
        '^'
        || regexp_replace(docx_path, '(-[0-9a-f-]{36})?\.docx$', '')
        || '(-[0-9a-f-]{36})?\.pdf$'
      )
    );

grant update (docx_path) on public.document_revisions to authenticated;

-- Restricts draft docx_path swaps to a new UUID-suffixed file of the same revision so members
-- cannot repoint a revision at another document or organization.
create function public.guard_draft_docx_path_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc record;
begin
  if new.docx_path is not distinct from old.docx_path then
    return new;
  end if;
  select d.client_id, d.work_accident_case_id
  into v_doc
  from public.client_documents d
  where d.id = old.document_id;
  if not found
    or v_doc.work_accident_case_id is not null
    or new.docx_path is null
    or new.docx_path !~ (
      '^' || old.organization_id::text || '/' || v_doc.client_id::text || '/' || old.document_id::text
      || '/' || old.revision::text || '-[0-9a-f-]{36}\.docx$'
    )
  then
    raise exception 'A draft file path must belong to this revision.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger document_revisions_guard_docx_path
  before update of docx_path on public.document_revisions
  for each row execute function public.guard_draft_docx_path_update();

revoke all on function public.guard_draft_docx_path_update() from public, anon, authenticated;

create or replace function public.is_readable_document_path(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.document_revisions r
    join public.client_documents d on d.id = r.document_id
    where (
      r.docx_path = p_path
      or r.pdf_path = p_path
      or regexp_replace(r.docx_path, '\.docx$', '.pdf') = p_path
      or regexp_replace(coalesce(r.docx_path, r.pdf_path), '\.(docx|pdf)$', '.signed.pdf') = p_path
      or (
        r.status = 'draft'
        and d.work_accident_case_id is null
        and p_path ~ (
          '^' || r.organization_id::text || '/' || d.client_id::text || '/' || d.id::text
          || '/' || r.revision::text || '(-[0-9a-f-]{36})?\.docx$'
        )
      )
    )
    and public.can_access_document(r.document_id)
  );
$$;

create or replace function public.is_draft_document_path(p_path text)
returns boolean language sql volatile security definer set search_path = '' as $$
  select exists (
    select 1
    from public.document_revisions r
    join public.client_documents d on d.id = r.document_id
    join public.clients c on c.id = d.client_id
    where (
      r.docx_path = p_path
      or r.pdf_path = p_path
      or regexp_replace(r.docx_path, '\.docx$', '.pdf') = p_path
      or (
        d.work_accident_case_id is null
        and p_path ~ (
          '^' || r.organization_id::text || '/' || d.client_id::text || '/' || d.id::text
          || '/' || r.revision::text || '(-[0-9a-f-]{36})?\.docx$'
        )
      )
    )
      and r.status = 'draft'
      and r.organization_id = public.current_organization_id()
      and c.archived_at is null
      and (c.stage <> 'lead' or public.organization_has_offers(c.organization_id))
      and public.can_access_document(d.id)
      and private.work_accident_accepts_document_writes(d.work_accident_case_id)
      and not exists (
        select 1 from public.document_revisions dossier
        where dossier.pdf_path = p_path and dossier.docx_path is null and dossier.id <> r.id
      )
    for share of r
  );
$$;

-- Checks the expected DOCX path under row lock so interactive issuing cannot commit hashes and
-- PDFs built from bytes replaced by a concurrent save or bulk update.
drop function if exists public.issue_work_accident_dossier(uuid, text);
drop function if exists public.issue_document_revision(uuid, text, text, text);
drop function if exists public.issue_document_revision(uuid, text, text, text, text);

create function public.issue_document_revision(
  p_revision_id uuid,
  p_docx_sha256 text,
  p_pdf_path text default null,
  p_pdf_sha256 text default null,
  p_expected_docx_path text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_revision public.document_revisions;
begin
  select * into v_revision
  from public.document_revisions r
  where r.id = p_revision_id
    and r.organization_id = public.current_organization_id()
    and public.can_access_document(r.document_id)
  for update;
  if not found then
    raise exception 'No such document revision.' using errcode = 'DOC01';
  end if;
  if v_revision.status <> 'draft' then
    raise exception 'Only a draft can be issued.' using errcode = 'DOC02';
  end if;
  if p_expected_docx_path is not null and v_revision.docx_path is distinct from p_expected_docx_path then
    raise exception 'Draft changed before issuing.' using errcode = 'DOC03';
  end if;

  perform 1 from public.client_documents d where d.id = v_revision.document_id for update;

  update public.document_revisions
  set status = 'superseded', superseded_at = now()
  where document_id = v_revision.document_id and status = 'issued';

  update public.document_revisions
  set status = 'issued', issued_at = now(), issued_by = auth.uid(),
      docx_sha256 = p_docx_sha256, pdf_path = p_pdf_path, pdf_sha256 = p_pdf_sha256
  where id = p_revision_id;
end;
$$;

revoke all on function public.issue_document_revision(uuid, text, text, text, text) from public, anon;
grant execute on function public.issue_document_revision(uuid, text, text, text, text) to authenticated;

create function public.issue_work_accident_dossier(p_revision_id uuid, p_pdf_sha256 text)
returns void language sql set search_path = '' as $$
  select public.issue_document_revision(p_revision_id, null, (
    select r.pdf_path from public.document_revisions r
    where r.id = p_revision_id and r.docx_path is null
  ), p_pdf_sha256, null);
$$;

revoke all on function public.issue_work_accident_dossier(uuid, text) from public, anon;
grant execute on function public.issue_work_accident_dossier(uuid, text) to authenticated;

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
  -- Effective specialist named on generated documents; during impersonation, the impersonated member.
  requested_by uuid references auth.users (id) on delete set null,
  -- Signed-in actor recorded as created_by / issued_by; during impersonation, the platform admin.
  created_by uuid references auth.users (id) on delete set null,
  requested_at timestamptz not null default now(),
  lease_holder text,
  lease_until timestamptz,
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
  expected_edited_at timestamptz,
  expected_generation_id uuid,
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
  attempt_count integer not null default 0
    constraint client_document_job_items_attempt_non_negative check (attempt_count >= 0),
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

-- An unfinished job older than an hour is closed so a dropped delivery never locks the set.
-- One still active raises unique_violation (23505).
create function public.start_client_document_job(
  p_organization_id uuid,
  p_client_id uuid,
  p_document_set text,
  p_action text,
  p_requested_by uuid,
  p_created_by uuid,
  p_document_ids uuid[],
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
        lease_holder = null,
        lease_until = null,
        finished_at = now()
    where id = v_stale;
  end if;

  insert into public.client_document_jobs (
    organization_id,
    client_id,
    document_set,
    action,
    section_id,
    requested_by,
    created_by,
    total_count
  )
  values (
    p_organization_id,
    p_client_id,
    p_document_set,
    p_action,
    p_section_id,
    p_requested_by,
    p_created_by,
    1
  )
  returning * into v_job;

  insert into public.client_document_job_items (
    job_id,
    document_id,
    position,
    expected_revision_id,
    expected_edited_at,
    expected_generation_id,
    type_key,
    title
  )
  select
    v_job.id,
    ordered.document_id,
    row_number() over (order by ordered.ord),
    case when p_action = 'issue' then draft.id else null end,
    case when p_action = 'issue' then draft.edited_at else null end,
    case when p_action = 'issue' then draft.generation_id else null end,
    ordered.type_key,
    ordered.title
  from (
    select distinct on (d.id)
      d.id as document_id,
      u.ord,
      d.type_key,
      d.title
    from unnest(p_document_ids) with ordinality as u(document_id, ord)
    join public.client_documents d
      on d.id = u.document_id
     and d.organization_id = p_organization_id
     and d.client_id = p_client_id
    order by d.id, u.ord
  ) as ordered
  left join lateral (
    select r.id, r.edited_at, r.generation_id
    from public.document_revisions r
    where r.document_id = ordered.document_id and r.status = 'draft'
    order by r.revision desc
    limit 1
    for share of r
  ) as draft on true
  where p_action = 'update' or draft.id is not null;

  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'No matching documents for this client.' using errcode = 'DOC04';
  end if;

  update public.client_document_jobs
  set total_count = v_count
  where id = v_job.id
  returning * into v_job;

  return v_job;
end;
$$;

create function public.claim_client_document_job(
  p_job_id uuid,
  p_holder text,
  p_lease_seconds integer default 120
)
returns table (
  outcome text,
  id uuid,
  organization_id uuid,
  client_id uuid,
  document_set text,
  action text,
  requested_by uuid,
  created_by uuid,
  lease_until timestamptz
)
language plpgsql
set search_path = ''
as $$
declare
  v_job public.client_document_jobs;
begin
  select * into v_job
  from public.client_document_jobs j
  where j.id = p_job_id and j.finished_at is null
  for update;
  if not found then
    return query select 'done'::text, null::uuid, null::uuid, null::uuid, null::text, null::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;

  if v_job.requested_at <= now() - interval '1 hour' then
    with failed as (
      update public.client_document_job_items
      set status = 'failed',
          reason = 'failed',
          detail = 'Operațiunea nu s-a încheiat într-o oră.',
          updated_at = now()
      where job_id = v_job.id and status = 'queued'
      returning 1
    )
    update public.client_document_jobs
    set failed_count = failed_count + (select count(*) from failed),
        lease_holder = null,
        lease_until = null,
        finished_at = now()
    where client_document_jobs.id = v_job.id;

    return query select 'done'::text, null::uuid, null::uuid, null::uuid, null::text, null::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;

  if v_job.lease_until is not null
    and v_job.lease_until > now()
    and v_job.lease_holder is distinct from p_holder
  then
    return query select
      'held'::text,
      v_job.id,
      v_job.organization_id,
      v_job.client_id,
      v_job.document_set,
      v_job.action,
      v_job.requested_by,
      v_job.created_by,
      v_job.lease_until;
    return;
  end if;

  update public.client_document_jobs
  set lease_holder = p_holder,
      lease_until = now() + make_interval(secs => greatest(p_lease_seconds, 10))
  where client_document_jobs.id = p_job_id
  returning * into v_job;

  return query select
    'claimed'::text,
    v_job.id,
    v_job.organization_id,
    v_job.client_id,
    v_job.document_set,
    v_job.action,
    v_job.requested_by,
    v_job.created_by,
    v_job.lease_until;
end;
$$;

create function public.release_client_document_job(
  p_job_id uuid,
  p_holder text
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.client_document_jobs
  set lease_holder = null, lease_until = null
  where id = p_job_id and lease_holder = p_holder;
end;
$$;

create function public.bump_client_document_job_item_attempt(
  p_job_id uuid,
  p_document_id uuid
)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_attempts integer;
begin
  update public.client_document_job_items
  set attempt_count = attempt_count + 1,
      updated_at = now()
  where job_id = p_job_id and document_id = p_document_id and status = 'queued'
  returning attempt_count into v_attempts;
  return coalesce(v_attempts, 0);
end;
$$;

create function public.record_client_document_job_item(
  p_job_id uuid,
  p_document_id uuid,
  p_status text,
  p_reason text default null,
  p_detail text default null,
  p_missing text[] default null
)
returns boolean
language plpgsql
set search_path = ''
as $$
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
    return false;
  end if;

  update public.client_document_jobs
  set done_count = done_count + (p_status = 'done')::integer,
      skipped_count = skipped_count + (p_status = 'skipped')::integer,
      failed_count = failed_count + (p_status = 'failed')::integer,
      finished_at = case
        when done_count + skipped_count + failed_count + 1 = total_count then now()
      end,
      lease_holder = case
        when done_count + skipped_count + failed_count + 1 = total_count then null
        else lease_holder
      end,
      lease_until = case
        when done_count + skipped_count + failed_count + 1 = total_count then null
        else lease_until
      end
  where id = p_job_id;
  return true;
end;
$$;

create function public.expire_stale_client_document_jobs()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_job_id uuid;
  v_closed integer := 0;
begin
  for v_job_id in
    select j.id
    from public.client_document_jobs j
    where j.finished_at is null
      and j.requested_at < now() - interval '1 hour'
    for update skip locked
  loop
    with failed as (
      update public.client_document_job_items
      set status = 'failed',
          reason = 'failed',
          detail = 'Operațiunea nu s-a încheiat într-o oră.',
          updated_at = now()
      where job_id = v_job_id and status = 'queued'
      returning 1
    )
    update public.client_document_jobs
    set failed_count = failed_count + (select count(*) from failed),
        lease_holder = null,
        lease_until = null,
        finished_at = now()
    where id = v_job_id;
    v_closed := v_closed + 1;
  end loop;
  return v_closed;
end;
$$;

-- Service-role issuing for background jobs, where auth.uid() and current_organization_id() are
-- null. Checks expected draft state atomically so an edit or regeneration in flight raises DOC03.
create function public.issue_client_document_revision(
  p_organization_id uuid,
  p_revision_id uuid,
  p_issued_by uuid,
  p_docx_sha256 text,
  p_pdf_path text default null,
  p_pdf_sha256 text default null,
  p_expected_edited_at timestamptz default null,
  p_expected_generation_id uuid default null,
  p_check_expected boolean default false,
  p_expected_docx_path text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_revision public.document_revisions;
begin
  select * into v_revision
  from public.document_revisions r
  where r.id = p_revision_id
    and r.organization_id = p_organization_id
  for update;
  if not found then
    raise exception 'No such document revision.' using errcode = 'DOC01';
  end if;
  if v_revision.status <> 'draft' then
    raise exception 'Only a draft can be issued.' using errcode = 'DOC02';
  end if;
  if (p_check_expected and (
    v_revision.edited_at is distinct from p_expected_edited_at
    or v_revision.generation_id is distinct from p_expected_generation_id
  )) or (p_expected_docx_path is not null and v_revision.docx_path is distinct from p_expected_docx_path) then
    raise exception 'Draft changed since the job started.' using errcode = 'DOC03';
  end if;

  perform 1 from public.client_documents d where d.id = v_revision.document_id for update;

  update public.document_revisions
  set status = 'superseded', superseded_at = now()
  where document_id = v_revision.document_id and status = 'issued';

  update public.document_revisions
  set status = 'issued',
      issued_at = now(),
      issued_by = p_issued_by,
      docx_sha256 = p_docx_sha256,
      pdf_path = p_pdf_path,
      pdf_sha256 = p_pdf_sha256
  where id = p_revision_id;
end;
$$;

revoke all on function public.start_client_document_job(uuid, uuid, text, text, uuid, uuid, uuid[], text) from public, anon, authenticated;
revoke all on function public.claim_client_document_job(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.release_client_document_job(uuid, text) from public, anon, authenticated;
revoke all on function public.bump_client_document_job_item_attempt(uuid, uuid) from public, anon, authenticated;
revoke all on function public.record_client_document_job_item(uuid, uuid, text, text, text, text[]) from public, anon, authenticated;
revoke all on function public.expire_stale_client_document_jobs() from public, anon, authenticated;
revoke all on function public.issue_client_document_revision(uuid, uuid, uuid, text, text, text, timestamptz, uuid, boolean, text) from public, anon, authenticated;

grant execute on function public.start_client_document_job(uuid, uuid, text, text, uuid, uuid, uuid[], text) to service_role;
grant execute on function public.claim_client_document_job(uuid, text, integer) to service_role;
grant execute on function public.release_client_document_job(uuid, text) to service_role;
grant execute on function public.bump_client_document_job_item_attempt(uuid, uuid) to service_role;
grant execute on function public.record_client_document_job_item(uuid, uuid, text, text, text, text[]) to service_role;
grant execute on function public.expire_stale_client_document_jobs() to service_role;
grant execute on function public.issue_client_document_revision(uuid, uuid, uuid, text, text, text, timestamptz, uuid, boolean, text) to service_role;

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
