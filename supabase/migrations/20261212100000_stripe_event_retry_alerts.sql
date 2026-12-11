alter table public.stripe_events
  -- Non-null once Discord was notified that this event stayed unprocessed; prevents hourly repeats.
  add column alerted_at timestamptz,
  -- Non-null when hourly retries must stop without marking the event processed (Stripe no longer
  -- holds the event, or an operator handled it manually).
  add column given_up_at timestamptz;
