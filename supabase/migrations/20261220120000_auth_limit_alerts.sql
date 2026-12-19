-- Supabase Auth answers a request it refuses at a limit as if a code were on its way, and never
-- calls our hooks for it (#517), so these counts are the only place a limit that was hit shows
-- up. The hour's alert is claimed here because the Workers that post it share no memory.

create table public.auth_limit_hours (
  kind text not null
    constraint auth_limit_hours_kind_format check (kind ~ '^[a-z][a-z0-9_]{0,39}$'),
  hour timestamptz not null
    constraint auth_limit_hours_hour_whole check (hour = date_trunc('hour', hour, 'UTC')),
  events integer not null default 0
    constraint auth_limit_hours_events_non_negative check (events >= 0),
  alerted boolean not null default false,
  primary key (kind, hour)
);

comment on table public.auth_limit_hours is
  'Value-free hourly counts of Supabase Auth sends, hook failures and limit refusals by kind, with whether the hour''s one Discord alert for the kind was claimed (#517). Never an address or a number.';

alter table public.auth_limit_hours enable row level security;

revoke all on table public.auth_limit_hours from public, anon, authenticated;
grant all on table public.auth_limit_hours to service_role;

create function public.record_auth_limit_event(p_kind text, p_alert_at integer)
returns table (hour timestamptz, events integer, alert_claimed boolean)
language plpgsql
set search_path = ''
as $$
declare
  v_hour timestamptz := date_trunc('hour', now(), 'UTC');
  v_events integer;
  v_claimed boolean;
begin
  insert into public.auth_limit_hours as h (kind, hour, events)
  values (p_kind, v_hour, 1)
  on conflict on constraint auth_limit_hours_pkey do update set events = h.events + 1
  returning h.events into v_events;

  update public.auth_limit_hours as h
  set alerted = true
  where h.kind = p_kind and h.hour = v_hour and not h.alerted and v_events >= p_alert_at
  returning true into v_claimed;

  if v_events = 1 then
    delete from public.auth_limit_hours as h where h.hour < v_hour - interval '30 days';
  end if;

  return query select v_hour, v_events, coalesce(v_claimed, false);
end;
$$;

comment on function public.record_auth_limit_event(text, integer) is
  'Counts one event of a kind in the current hour and claims the hour''s alert for the kind once the count reaches p_alert_at.';

create function public.release_auth_limit_alert(p_kind text, p_hour timestamptz)
returns void
language sql
set search_path = ''
as $$
  update public.auth_limit_hours set alerted = false where kind = p_kind and hour = p_hour;
$$;

comment on function public.release_auth_limit_alert(text, timestamptz) is
  'Gives back an hour''s alert claim when Discord did not take the post.';

revoke all on function public.record_auth_limit_event(text, integer)
  from public, anon, authenticated;
grant execute on function public.record_auth_limit_event(text, integer) to service_role;
revoke all on function public.release_auth_limit_alert(text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.release_auth_limit_alert(text, timestamptz) to service_role;
