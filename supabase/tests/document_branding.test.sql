begin;
select plan(16);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'specialist@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('bbbbbbbb-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other@test', 'x', now(), '{"provider":"email"}', '{}', now(), now());

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Org'),
  ('22222222-0000-4000-8000-000000000001', 'Other Org');

insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'specialist'),
  ('bbbbbbbb-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'owner');

create or replace function pg_temp.act_as(user_id text)
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', user_id, 'role', 'authenticated', 'aal', 'aal1',
    'app_metadata', '{"provider":"email"}'::jsonb
  )::text, true);
end;
$$;

create or replace function pg_temp.subscribe(p_plan text, p_status text, p_trial_ends_at timestamptz)
returns void
language sql
as $$
  delete from public.subscriptions where organization_id = '11111111-0000-4000-8000-000000000001';
  insert into public.subscriptions (organization_id, plan, status, trial_ends_at, access_until)
  values (
    '11111111-0000-4000-8000-000000000001',
    p_plan::public.subscription_plan,
    p_status::public.subscription_status,
    p_trial_ends_at,
    case when p_status = 'active' then null else now() + interval '30 days' end
  );
$$;

create or replace function pg_temp.prints()
returns boolean
language sql
as $$
  select public.prints_branding(o) from public.organizations o
  where o.id = '11111111-0000-4000-8000-000000000001';
$$;

select pg_temp.subscribe('profesional', 'active', null);
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select ok(pg_temp.prints(), 'the line is on until somebody switches it off');

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000002');
update public.organizations set documents_show_branding = false
  where id = '11111111-0000-4000-8000-000000000001';
select ok(pg_temp.prints(), 'a specialist does not switch it off');

select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000001');
update public.organizations set documents_show_branding = false
  where id = '11111111-0000-4000-8000-000000000001';
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select ok(pg_temp.prints(), 'nor does the owner of another organization');

select lives_ok(
  $$ update public.organizations set documents_show_branding = false
     where id = '11111111-0000-4000-8000-000000000001' $$,
  'the owner switches it off'
);
select ok(not pg_temp.prints(), 'and Profesional prints without it');

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000002');
select ok(not pg_temp.prints(), 'for a specialist as well');

reset role;
select set_config('request.jwt.claims', '', true);
set local role service_role;
select ok(not pg_temp.prints(), 'and for the secret key, which draws the signed sheets');
reset role;

select pg_temp.subscribe('enterprise', 'active', null);
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select ok(not pg_temp.prints(), 'Enterprise prints without it');

reset role;
select pg_temp.subscribe('start', 'trialing', now() + interval '3 days');
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select ok(not pg_temp.prints(), 'a trial prints without it, also with Start chosen');

reset role;
select pg_temp.subscribe('start', 'trialing', now() - interval '1 day');
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select ok(pg_temp.prints(), 'an ended trial on Start prints it again');

reset role;
select pg_temp.subscribe('start', 'active', null);
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select ok(pg_temp.prints(), 'Start prints it whatever was chosen before');
select ok(
  not (select documents_show_branding from public.organizations
       where id = '11111111-0000-4000-8000-000000000001'),
  'the choice itself is kept'
);

reset role;
set local role service_role;
select set_config('request.jwt.claims', '', true);
select ok(pg_temp.prints(), 'the secret key prints it on Start too');
reset role;

select pg_temp.subscribe('profesional', 'active', null);
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select ok(not pg_temp.prints(), 'and is back with Profesional');

select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000001');
select ok(
  public.prints_branding(
    jsonb_populate_record(
      null::public.organizations,
      '{"id":"11111111-0000-4000-8000-000000000001","documents_show_branding":false}'
    )
  ),
  'a made-up row of another organization says nothing about its plan'
);

reset role;
set local role anon;
select throws_ok(
  $$ select public.prints_branding(null::public.organizations) $$,
  '42501', null,
  'nobody asks without signing in'
);

reset role;
select * from finish();
rollback;
