-- What each person chose about usage analytics and session replay, separately in the app and on
-- the portal (ADR 056). It belongs to the account, not to an organization.

create type public.analytics_application as enum ('app', 'portal');
create type public.analytics_purpose as enum ('analytics', 'replay');

create table public.analytics_choices (
  id bigint generated always as identity primary key,
  account_id uuid not null references auth.users (id) on delete cascade,
  application public.analytics_application not null,
  purpose public.analytics_purpose not null,
  granted boolean not null,
  notice_version text not null
    constraint analytics_choices_notice_version_date check (notice_version ~ '^\d{4}-\d{2}-\d{2}$'),
  chosen_at timestamptz not null default now()
);

comment on table public.analytics_choices is
  'Every grant, refusal and withdrawal, never changed. The highest id per account, application and purpose is in force; no row means the person never chose.';

create index analytics_choices_latest_idx
  on public.analytics_choices (account_id, application, purpose, id desc);

alter table public.analytics_choices enable row level security;

-- The secret key too: nobody but the person reads a choice, and the admin area and the portal's
-- reads run on that key.
revoke all on table public.analytics_choices from anon, authenticated, service_role;
grant select on table public.analytics_choices to authenticated;

-- auth.uid(), not effective_user_id(): an impersonating admin must not see the member's choices.
create policy "People read their own analytics choices"
  on public.analytics_choices for select to authenticated
  using (account_id = (select auth.uid()));

create function public.my_analytics_choices(p_application public.analytics_application)
returns table (
  purpose public.analytics_purpose,
  granted boolean,
  notice_version text,
  chosen_at timestamptz
)
language sql
stable
set search_path = ''
as $$
  select distinct on (c.purpose) c.purpose, c.granted, c.notice_version, c.chosen_at
  from public.analytics_choices c
  where c.account_id = (select auth.uid()) and c.application = p_application
  order by c.purpose, c.id desc;
$$;

create function public.set_analytics_choice(
  p_application public.analytics_application,
  p_purpose public.analytics_purpose,
  p_granted boolean,
  p_notice_version text
)
returns table (
  purpose public.analytics_purpose,
  granted boolean,
  notice_version text,
  chosen_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  in_force public.analytics_choices;
begin
  if not public.session_is_active() then
    raise exception 'session_ended' using errcode = 'SES01';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('analytics_choices:' || auth.uid()::text, 0));

  select c.* into in_force
  from public.analytics_choices c
  where c.account_id = auth.uid() and c.application = p_application and c.purpose = p_purpose
  order by c.id desc
  limit 1;

  -- A request sent again after a lost answer is not a second decision.
  if (in_force.granted, in_force.notice_version) is distinct from (p_granted, p_notice_version) then
    insert into public.analytics_choices (account_id, application, purpose, granted, notice_version)
    values (auth.uid(), p_application, p_purpose, p_granted, p_notice_version);
  end if;

  return query select * from public.my_analytics_choices(p_application);
end;
$$;

revoke all on function public.my_analytics_choices(public.analytics_application)
  from public, anon, service_role;
revoke all on function public.set_analytics_choice(public.analytics_application, public.analytics_purpose, boolean, text)
  from public, anon, service_role;
grant execute on function public.my_analytics_choices(public.analytics_application) to authenticated;
grant execute on function public.set_analytics_choice(public.analytics_application, public.analytics_purpose, boolean, text)
  to authenticated;
