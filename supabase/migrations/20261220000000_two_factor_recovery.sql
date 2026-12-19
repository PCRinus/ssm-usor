-- Two-factor recovery codes and audited admin MFA resets.
-- Recovery code hashes and rate-limit attempts are readable and writable only by the API's
-- secret-key client; authenticated sessions never read them through PostgREST.

create table public.mfa_recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  unique (user_id, code_hash)
);

comment on table public.mfa_recovery_codes is
  'Hashed one-time recovery codes for accounts with TOTP two-factor authentication. Plain codes are shown once on generation and never stored.';

create index mfa_recovery_codes_unused_idx
  on public.mfa_recovery_codes (user_id) where used_at is null;

alter table public.mfa_recovery_codes enable row level security;
revoke all on table public.mfa_recovery_codes from public, anon, authenticated;
grant select, insert, update, delete on table public.mfa_recovery_codes to service_role;

create table public.mfa_recovery_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  attempted_at timestamptz not null default now()
);

comment on table public.mfa_recovery_attempts is
  'Failed recovery-code submissions per account, used to rate-limit recovery attempts.';

create index mfa_recovery_attempts_user_time_idx
  on public.mfa_recovery_attempts (user_id, attempted_at desc);

alter table public.mfa_recovery_attempts enable row level security;
revoke all on table public.mfa_recovery_attempts from public, anon, authenticated;
grant select, insert, delete on table public.mfa_recovery_attempts to service_role;

create function public.replace_mfa_recovery_codes(p_user_id uuid, p_code_hashes text[])
returns table (remaining integer, generated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
begin
  perform pg_advisory_xact_lock(hashtextextended('mfa_recovery_codes:' || p_user_id::text, 0));
  delete from public.mfa_recovery_codes where user_id = p_user_id;
  delete from public.mfa_recovery_attempts where user_id = p_user_id;
  insert into public.mfa_recovery_codes (user_id, code_hash, created_at)
  select p_user_id, h, v_now from unnest(p_code_hashes) as h;
  return query select coalesce(cardinality(p_code_hashes), 0)::integer, v_now;
end;
$$;

create function public.mfa_recovery_status(p_user_id uuid)
returns table (remaining integer, generated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select
    count(*) filter (where c.used_at is null)::integer,
    max(c.created_at)
  from public.mfa_recovery_codes c
  where c.user_id = p_user_id;
$$;

create function public.consume_mfa_recovery_code(p_user_id uuid, p_code_hash text)
returns table (status text, remaining integer, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempts integer;
  v_oldest timestamptz;
  v_matched uuid;
  v_remaining integer;
  v_retry integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('mfa_recovery_codes:' || p_user_id::text, 0));

  delete from public.mfa_recovery_attempts
  where user_id = p_user_id and attempted_at < now() - interval '15 minutes';

  select count(*)::integer, min(a.attempted_at)
  into v_attempts, v_oldest
  from public.mfa_recovery_attempts a
  where a.user_id = p_user_id;

  select count(*)::integer
  into v_remaining
  from public.mfa_recovery_codes c
  where c.user_id = p_user_id and c.used_at is null;

  if v_attempts >= 5 then
    v_retry := greatest(1, ceil(extract(epoch from (v_oldest + interval '15 minutes' - now())))::integer);
    return query select 'rate_limited'::text, v_remaining, v_retry;
    return;
  end if;

  update public.mfa_recovery_codes c
  set used_at = now()
  where c.user_id = p_user_id and c.code_hash = p_code_hash and c.used_at is null
  returning c.id into v_matched;

  if v_matched is not null then
    delete from public.mfa_recovery_attempts where user_id = p_user_id;
    return query select 'consumed'::text, greatest(v_remaining - 1, 0), 0;
    return;
  end if;

  insert into public.mfa_recovery_attempts (user_id) values (p_user_id);
  return query select 'invalid'::text, v_remaining, 0;
end;
$$;

create function public.clear_mfa_recovery_codes(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('mfa_recovery_codes:' || p_user_id::text, 0));
  delete from public.mfa_recovery_codes where user_id = p_user_id;
  delete from public.mfa_recovery_attempts where user_id = p_user_id;
end;
$$;

revoke all on function public.replace_mfa_recovery_codes(uuid, text[]) from public, anon, authenticated;
revoke all on function public.mfa_recovery_status(uuid) from public, anon, authenticated;
revoke all on function public.consume_mfa_recovery_code(uuid, text) from public, anon, authenticated;
revoke all on function public.clear_mfa_recovery_codes(uuid) from public, anon, authenticated;
grant execute on function public.replace_mfa_recovery_codes(uuid, text[]) to service_role;
grant execute on function public.mfa_recovery_status(uuid) to service_role;
grant execute on function public.consume_mfa_recovery_code(uuid, text) to service_role;
grant execute on function public.clear_mfa_recovery_codes(uuid) to service_role;

create table public.mfa_resets (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null references auth.users (id),
  target_user_id uuid not null references auth.users (id),
  reason text not null
    constraint mfa_resets_reason_given check (char_length(btrim(reason)) >= 1)
    constraint mfa_resets_reason_length check (char_length(reason) <= 500),
  factors_removed integer not null
    constraint mfa_resets_factors_nonnegative check (factors_removed >= 0),
  created_at timestamptz not null default now(),
  constraint mfa_resets_distinct_users check (admin_user_id <> target_user_id)
);

comment on table public.mfa_resets is
  'Platform admin resets of a member''s two-factor authenticators; rows are kept as an audit trail.';

create index mfa_resets_target_idx on public.mfa_resets (target_user_id, created_at desc);

alter table public.mfa_resets enable row level security;
revoke all on table public.mfa_resets from public, anon, authenticated;
grant select, insert on table public.mfa_resets to service_role;

alter table audit.events drop constraint events_action_known;
alter table audit.events add constraint events_action_known check (
  action in (
    'insert',
    'update',
    'delete',
    'impersonation_started',
    'impersonation_ended',
    'client_deleted',
    'import_copy_opened',
    'import_copy_file_opened',
    'legal_change_resolved',
    'legal_act_verified',
    'mfa_reset'
  )
);

create function audit.record_mfa_reset()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source text := (select a.source from audit.current_actor() as a);
  v_organization_id uuid := (
    select m.organization_id from public.organization_members m where m.user_id = new.target_user_id
  );
begin
  insert into audit.events (action, table_name, row_id, organization_id, details, actor_id, impersonating_user_id, source)
  values (
    'mfa_reset',
    'mfa_resets',
    new.id,
    v_organization_id,
    jsonb_build_object('reason', new.reason, 'factors_removed', new.factors_removed),
    new.admin_user_id,
    new.target_user_id,
    v_source
  );
  return null;
end;
$$;

create trigger mfa_resets_audit after insert on public.mfa_resets
  for each row execute function audit.record_mfa_reset();

drop function public.admin_list_members(text, integer, integer);

create function public.admin_list_members(
  p_search text default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  email text,
  full_name text,
  organization_id uuid,
  organization_name text,
  role public.organization_role,
  subscription_plan public.subscription_plan,
  subscription_status public.subscription_status,
  last_sign_in_at timestamptz,
  has_mfa boolean,
  total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with term as (
    select lower(public.unaccent_immutable(nullif(btrim(p_search), ''))) as value
  )
  select
    m.user_id,
    u.email::text,
    p.full_name,
    o.id,
    o.name,
    m.role,
    s.plan,
    s.status,
    u.last_sign_in_at,
    exists (
      select 1
      from auth.mfa_factors f
      where f.user_id = m.user_id and f.status = 'verified'
    ),
    count(*) over ()
  from public.organization_members m
  join public.organizations o on o.id = m.organization_id
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.user_id = m.user_id
  left join public.subscriptions s on s.organization_id = m.organization_id
  cross join term
  where term.value is null
    or strpos(lower(coalesce(u.email, '')), term.value) > 0
    or strpos(lower(public.unaccent_immutable(coalesce(p.full_name, ''))), term.value) > 0
    or strpos(lower(public.unaccent_immutable(o.name)), term.value) > 0
  order by lower(o.name), o.id, lower(coalesce(p.full_name, u.email::text)), m.user_id
  limit greatest(p_limit, 0) offset greatest(p_offset, 0);
$$;

comment on function public.admin_list_members(text, integer, integer) is
  'Every organization member across organizations for the admin area (ADR 038), by organization then name, with the account''s email, last sign-in, verified MFA status, the organization''s subscription plan and status, and the total of the filtered list.';

revoke all on function public.admin_list_members(text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_members(text, integer, integer) to service_role;

notify pgrst, 'reload schema';
