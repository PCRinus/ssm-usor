alter table public.stripe_events
  -- Non-null while a delivery holds the lease; cleared on failure so Stripe retries proceed at
  -- once, and kept on success as the last attempt timestamp.
  add column attempted_at timestamptz,
  add column attempts int not null default 1
    constraint stripe_events_attempts_positive check (attempts >= 1);

create function public.claim_stripe_event(
  p_id text,
  p_type text,
  p_lease_seconds int default 300
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_processed_at timestamptz;
begin
  if p_lease_seconds is null or p_lease_seconds <= 0 then
    raise exception 'lease_seconds_invalid' using errcode = '22023';
  end if;

  insert into public.stripe_events (id, type, attempted_at, attempts)
  values (p_id, p_type, now(), 1)
  on conflict (id) do nothing;

  if found then
    return 'new';
  end if;

  update public.stripe_events
  set attempted_at = now(),
      attempts = attempts + 1,
      error = null
  where id = p_id
    and processed_at is null
    and (
      attempted_at is null
      or attempted_at <= now() - make_interval(secs => p_lease_seconds)
    );

  if found then
    return 'retry';
  end if;

  select processed_at
  into v_processed_at
  from public.stripe_events
  where id = p_id;

  if v_processed_at is not null then
    return 'done';
  end if;

  return 'in_progress';
end;
$$;

revoke all on function public.claim_stripe_event(text, text, int) from public, anon, authenticated;
grant execute on function public.claim_stripe_event(text, text, int) to service_role;

-- Earlier concurrent deliveries wrote duplicate rows for the same Stripe event; keep the first
-- before the partial unique index enforces it.
delete from public.subscription_changes sc
using (
  select id
  from (
    select
      id,
      row_number() over (
        partition by organization_id, change, details ->> 'stripe_event', coalesce(details ->> 'stripe_invoice', '')
        order by id
      ) as rn
    from public.subscription_changes
    where source = 'stripe'
      and details ? 'stripe_event'
      and details ->> 'stripe_event' is not null
  ) ranked
  where rn > 1
) duplicates
where sc.id = duplicates.id;

create unique index subscription_changes_stripe_event_unique_idx
  on public.subscription_changes (
    organization_id,
    change,
    (details ->> 'stripe_event'),
    (coalesce(details ->> 'stripe_invoice', ''))
  )
  where source = 'stripe' and details ? 'stripe_event';
