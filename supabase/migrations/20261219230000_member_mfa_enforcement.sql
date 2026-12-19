-- Enforce an enrolled member's second factor at the database boundary.
-- Accounts without a verified MFA factor remain authorized at aal1, and portal
-- participation queries stay untouched so client participants never hit MFA gates.

create function public.member_mfa_satisfied()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
    or not exists (
      select 1
      from auth.mfa_factors f
      where f.user_id = (select auth.uid())
        and f.status = 'verified'
    );
$$;

revoke all on function public.member_mfa_satisfied() from public, anon;
grant execute on function public.member_mfa_satisfied() to authenticated, service_role;

create or replace function public.current_organization_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.organization_members m
  where m.user_id = public.effective_user_id()
    and public.member_mfa_satisfied();
$$;

-- MFA01 rather than no rows: the API answers an enrolled member at aal1 with 403 aal2_required.
create or replace function public.current_membership()
returns table (
  user_id uuid,
  organization_id uuid,
  role public.organization_role,
  access public.access_level
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.session_is_active() then
    raise exception 'session_ended' using errcode = 'SES01';
  end if;
  if not public.member_mfa_satisfied() then
    raise exception 'aal2_required' using errcode = 'MFA01';
  end if;
  return query
    select m.user_id, m.organization_id, m.role, public.access_at(s.access_until)
    from public.organization_members m
    left join public.subscriptions s on s.organization_id = m.organization_id
    where m.user_id = public.effective_user_id();
end;
$$;

alter policy "users read their profile and their organization's" on public.profiles
  using (
    (select public.member_mfa_satisfied())
    and (
      user_id = (select auth.uid())
      or exists (
        select 1
        from public.organization_members m
        where m.user_id = profiles.user_id
          and m.organization_id = (select public.current_organization_id())
      )
    )
  );

alter policy "users create their profile" on public.profiles
  with check (
    user_id = (select auth.uid())
    and (select public.member_mfa_satisfied())
  );

alter policy "users update their profile" on public.profiles
  using (
    user_id = (select auth.uid())
    and (select public.member_mfa_satisfied())
  )
  with check (
    user_id = (select auth.uid())
    and (select public.member_mfa_satisfied())
  );

alter policy "users read their own skipped steps" on public.setup_step_skips
  using (
    user_id = (select auth.uid())
    and (select public.member_mfa_satisfied())
  );

alter policy "users skip their own steps" on public.setup_step_skips
  with check (
    user_id = (select auth.uid())
    and (select public.member_mfa_satisfied())
  );

alter policy "users undo their own skips" on public.setup_step_skips
  using (
    user_id = (select auth.uid())
    and (select public.member_mfa_satisfied())
  );

create or replace function public.my_open_invitations()
returns table (
  organization_name text,
  inviter_name text,
  role public.organization_role,
  expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.session_is_active() then
    raise exception 'session_ended' using errcode = 'SES01';
  end if;
  if not public.member_mfa_satisfied() then
    raise exception 'aal2_required' using errcode = 'MFA01';
  end if;
  return query
    select o.name, p.full_name, i.role, i.expires_at
    from auth.users u
    join public.organization_invitations i on i.email = lower(u.email)
    join public.organizations o on o.id = i.organization_id
    left join public.profiles p on p.user_id = i.invited_by
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
      and i.accepted_at is null
      and i.revoked_at is null
      and i.expires_at > now()
    order by i.created_at desc;
end;
$$;

create or replace function public.accept_organization_invitation(
  invitation_token_hash text,
  new_full_name text default null,
  accepted_terms_version text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.session_is_active() then
    raise exception 'session_ended' using errcode = 'SES01';
  end if;
  if not public.member_mfa_satisfied() then
    raise exception 'aal2_required' using errcode = 'MFA01';
  end if;
  return public.accept_invitation_as(
    invitation_token_hash, auth.uid(), new_full_name, accepted_terms_version
  );
end;
$$;

create or replace function public.create_organization(
  organization_name text,
  owner_full_name text,
  accepted_terms_version text,
  accepts_special_clauses boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  organization uuid;
  trial_end timestamptz := now() + interval '14 days';
begin
  if not public.session_is_active() then
    raise exception 'session_ended' using errcode = 'SES01';
  end if;
  if not public.member_mfa_satisfied() then
    raise exception 'aal2_required' using errcode = 'MFA01';
  end if;

  if caller is null or not exists (
    select 1 from auth.users u where u.id = caller and u.email_confirmed_at is not null
  ) then
    raise exception 'email_not_confirmed' using errcode = '42501';
  end if;

  if accepts_special_clauses is not true then
    raise exception 'special_clauses_not_accepted' using errcode = '22023';
  end if;

  if exists (select 1 from public.organization_members m where m.user_id = caller) then
    raise exception 'already_in_organization' using errcode = 'ORG01';
  end if;

  insert into public.organizations (
    name, terms_version, terms_accepted_at, terms_accepted_by, special_clauses_accepted_at
  )
  values (btrim(organization_name), accepted_terms_version, now(), caller, now())
  returning id into organization;

  begin
    insert into public.organization_members (user_id, organization_id, role)
    values (caller, organization, 'owner');
  exception when unique_violation then
    raise exception 'already_in_organization' using errcode = 'ORG01';
  end;

  insert into public.profiles (user_id, full_name, terms_version, terms_accepted_at)
  values (caller, btrim(owner_full_name), accepted_terms_version, now())
  on conflict (user_id) do update
    set full_name = excluded.full_name,
        terms_version = excluded.terms_version,
        terms_accepted_at = excluded.terms_accepted_at;

  insert into public.subscriptions (organization_id, plan, status, trial_ends_at, access_until)
  values (organization, 'profesional', 'trialing', trial_end, trial_end);

  insert into public.subscription_changes (organization_id, source, change, details)
  values (organization, 'onboarding', 'trial_started', jsonb_build_object('trial_ends_at', trial_end));

  return organization;
end;
$$;

alter policy "People read their own analytics choices" on public.analytics_choices
  using (
    account_id = (select auth.uid())
    and (application <> 'app' or (select public.member_mfa_satisfied()))
  );

create or replace function public.my_analytics_choices(p_application public.analytics_application)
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
  where c.account_id = (select auth.uid())
    and c.application = p_application
    and (p_application <> 'app' or (select public.member_mfa_satisfied()))
  order by c.purpose, c.id desc;
$$;

create or replace function public.set_analytics_choice(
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
  if p_application = 'app' and not public.member_mfa_satisfied() then
    raise exception 'aal2_required' using errcode = 'MFA01';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('analytics_choices:' || auth.uid()::text, 0));

  select c.* into in_force
  from public.analytics_choices c
  where c.account_id = auth.uid() and c.application = p_application and c.purpose = p_purpose
  order by c.id desc
  limit 1;

  if (in_force.granted, in_force.notice_version) is distinct from (p_granted, p_notice_version) then
    insert into public.analytics_choices (account_id, application, purpose, granted, notice_version)
    values (auth.uid(), p_application, p_purpose, p_granted, p_notice_version);
  end if;

  return query select * from public.my_analytics_choices(p_application);
end;
$$;

notify pgrst, 'reload schema';
