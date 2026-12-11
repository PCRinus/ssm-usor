alter table public.stripe_events
  -- Non-null once Discord was notified that this event stayed unprocessed; prevents hourly repeats.
  add column alerted_at timestamptz;
