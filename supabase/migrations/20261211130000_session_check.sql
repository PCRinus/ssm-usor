-- The API checks an access token's signature itself instead of asking Supabase Auth, which
-- leaves a token usable until it expires after its session has ended. The lookups every member
-- and participant request makes anyway refuse such a token (ADR 053). With impersonation the
-- session is the admin's own, which is whose token it is. A banned or soft-deleted account is
-- refused too, as Supabase Auth refused it.
create function public.session_is_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.sessions s
    join auth.users u on u.id = s.user_id
    where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and s.user_id = auth.uid()
      and (s.not_after is null or s.not_after > now())
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
  );
$$;

revoke all on function public.session_is_active() from public, anon;
grant execute on function public.session_is_active() to authenticated, service_role;

-- SES01 rather than no rows: the API answers an ended session with 401, a missing membership
-- with 403.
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
  return query
    select m.user_id, m.organization_id, m.role, public.access_at(s.access_until)
    from public.organization_members m
    left join public.subscriptions s on s.organization_id = m.organization_id
    where m.user_id = public.effective_user_id();
end;
$$;

create or replace function public.current_participations()
returns table (
  participant_id uuid,
  organization_id uuid,
  organization_name text,
  client_id uuid,
  client_name text,
  kind public.participant_kind,
  employee_id uuid,
  full_name text,
  notice_version text,
  language text,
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
  return query
    select
      p.id,
      p.organization_id,
      o.name,
      p.client_id,
      c.legal_name,
      p.kind,
      p.employee_id,
      coalesce(e.last_name || ' ' || e.first_name, p.full_name),
      p.notice_version,
      p.language,
      public.access_at(s.access_until)
    from public.client_participants p
    join public.organizations o on o.id = p.organization_id
    join public.clients c on c.id = p.client_id
    left join public.employees e on e.id = p.employee_id
    left join public.subscriptions s on s.organization_id = p.organization_id
    where p.user_id = auth.uid() and p.revoked_at is null
    order by c.legal_name, p.created_at;
end;
$$;

notify pgrst, 'reload schema';
