alter table public.stripe_events
  -- Non-null once Discord was notified that this event stayed unprocessed; prevents hourly repeats.
  add column alerted_at timestamptz,
  -- Non-null when retries and redeliveries must stop without marking the event processed (Stripe
  -- no longer holds the event, or an operator handled it manually).
  add column given_up_at timestamptz;

create or replace function public.claim_stripe_event(
  p_id text,
  p_type text,
  p_lease_seconds int default 300
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_finished boolean;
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
    and given_up_at is null
    and (
      attempted_at is null
      or attempted_at <= now() - make_interval(secs => p_lease_seconds)
    );

  if found then
    return 'retry';
  end if;

  select (processed_at is not null or given_up_at is not null)
  into v_finished
  from public.stripe_events
  where id = p_id;

  if v_finished then
    return 'done';
  end if;

  return 'in_progress';
end;
$$;
