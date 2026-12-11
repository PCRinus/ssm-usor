-- Value-free telemetry for AI readings outside the document imports (statement ID read,
-- safety data sheet, and future readings): powers per-day fallback alert deduplication
-- across Worker isolates and the daily summary line (ADR 037, #1401).

create table public.ai_reading_runs (
  id uuid primary key default gen_random_uuid(),
  kind text not null
    constraint ai_reading_runs_kind_format check (kind ~ '^[a-z][a-z0-9_]{0,39}$'),
  organization_id uuid references public.organizations (id) on delete set null,
  reading_key text
    constraint ai_reading_runs_reading_key_format check (
      reading_key is null or reading_key ~ '^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,79}$'
    ),
  outcome text not null
    constraint ai_reading_runs_outcome_check check (outcome in ('succeeded', 'refused', 'failed')),
  reason text
    constraint ai_reading_runs_reason_format check (
      reason is null or reason ~ '^[a-zA-Z][a-zA-Z0-9_.:/-]{0,59}$'
    ),
  http_status smallint
    constraint ai_reading_runs_http_status_check check (
      http_status is null or http_status between 100 and 599
    ),
  model text
    constraint ai_reading_runs_model_format check (
      model is null or model ~ '^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,79}$'
    ),
  fallback_from text
    constraint ai_reading_runs_fallback_from_format check (
      fallback_from is null or fallback_from ~ '^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,79}$'
    ),
  fallback_reason text
    constraint ai_reading_runs_fallback_reason_format check (
      fallback_reason is null or fallback_reason ~ '^[a-zA-Z][a-zA-Z0-9_.:/-]{0,59}$'
    ),
  fallback_alerted_day date,
  cost_usd numeric(10, 6) not null default 0
    constraint ai_reading_runs_cost_non_negative check (cost_usd >= 0),
  created_at timestamptz not null default now(),
  constraint ai_reading_runs_fallback_pair check (
    (fallback_from is null) = (fallback_reason is null)
  ),
  constraint ai_reading_runs_fallback_alerted_requires_fallback check (
    fallback_alerted_day is null or fallback_reason is not null
  )
);

-- At most one fallback alert per UTC day, per reading kind and fallback reason, across isolates.
create unique index ai_reading_runs_fallback_alert_once_idx
  on public.ai_reading_runs (kind, fallback_reason, fallback_alerted_day)
  where fallback_alerted_day is not null;

-- Supports the daily summary range query on [from, to).
create index ai_reading_runs_created_at_idx
  on public.ai_reading_runs (created_at);

create index ai_reading_runs_organization_idx
  on public.ai_reading_runs (organization_id)
  where organization_id is not null;

comment on table public.ai_reading_runs is
  'Value-free records of AI readings outside the document imports (statement ID read, safety data sheet, and future readings): ids, reason codes, model names, fallback status and USD cost only, never document content or names (ADR 037).';
comment on column public.ai_reading_runs.fallback_alerted_day is
  'UTC calendar day for which this run claimed the once-per-day fallback alert for (kind, fallback_reason); null when no alert was claimed.';

alter table public.ai_reading_runs enable row level security;

revoke all on table public.ai_reading_runs from public, anon, authenticated;
grant all on table public.ai_reading_runs to service_role;

create function public.record_ai_reading_run(
  p_kind text,
  p_outcome text,
  p_organization_id uuid default null,
  p_reading_key text default null,
  p_reason text default null,
  p_http_status smallint default null,
  p_model text default null,
  p_fallback_from text default null,
  p_fallback_reason text default null,
  p_cost_usd numeric default 0,
  p_claim_fallback_alert boolean default false,
  p_fallback_day date default null
)
returns table (run_id uuid, fallback_alert_claimed boolean)
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_day date;
begin
  if p_claim_fallback_alert and p_fallback_reason is not null then
    v_day := coalesce(p_fallback_day, (now() at time zone 'utc')::date);
    insert into public.ai_reading_runs (
      kind, organization_id, reading_key, outcome, reason, http_status,
      model, fallback_from, fallback_reason, fallback_alerted_day, cost_usd
    )
    values (
      p_kind, p_organization_id, p_reading_key, p_outcome, p_reason, p_http_status,
      p_model, p_fallback_from, p_fallback_reason, v_day, coalesce(p_cost_usd, 0)
    )
    on conflict (kind, fallback_reason, fallback_alerted_day)
      where fallback_alerted_day is not null
      do nothing
    returning id into v_id;

    if v_id is not null then
      return query select v_id, true;
      return;
    end if;
  end if;

  insert into public.ai_reading_runs (
    kind, organization_id, reading_key, outcome, reason, http_status,
    model, fallback_from, fallback_reason, fallback_alerted_day, cost_usd
  )
  values (
    p_kind, p_organization_id, p_reading_key, p_outcome, p_reason, p_http_status,
    p_model, p_fallback_from, p_fallback_reason, null, coalesce(p_cost_usd, 0)
  )
  returning id into v_id;

  return query select v_id, false;
end;
$$;

comment on function public.record_ai_reading_run(
  text, text, uuid, text, text, smallint, text, text, text, numeric, boolean, date
) is
  'Records one value-free AI reading run and, when requested on a fallback, atomically claims the once-per-UTC-day fallback alert slot for (kind, fallback_reason).';

revoke all on function public.record_ai_reading_run(
  text, text, uuid, text, text, smallint, text, text, text, numeric, boolean, date
) from public, anon, authenticated;
grant execute on function public.record_ai_reading_run(
  text, text, uuid, text, text, smallint, text, text, text, numeric, boolean, date
) to service_role;
