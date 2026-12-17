begin;
select plan(22);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('bbbbbbbb-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'specialist@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('cccccccc-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@test', 'x', now(), '{"provider":"email","role":"admin"}', '{}', now(), now()),
  ('dddddddd-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'worker@test', 'x', now(), '{"provider":"email"}', '{}', now(), now());

insert into auth.sessions (id, user_id) values
  ('5e550000-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('5e550000-0000-4000-8000-00000000000b', 'bbbbbbbb-0000-4000-8000-000000000001'),
  ('5e550000-0000-4000-8000-00000000000c', 'cccccccc-0000-4000-8000-000000000001'),
  ('5e550000-0000-4000-8000-00000000000d', 'dddddddd-0000-4000-8000-000000000001');

insert into public.organizations (id, name) values ('11111111-0000-4000-8000-000000000001', 'Org A');
insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner'),
  ('bbbbbbbb-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'specialist');
insert into public.subscriptions (organization_id, plan, status, trial_ends_at, access_until)
values ('11111111-0000-4000-8000-000000000001', 'profesional', 'trialing', now() - interval '1 day', now() - interval '1 day')
on conflict (organization_id) do update set trial_ends_at = excluded.trial_ends_at, access_until = excluded.access_until;
insert into public.clients (id, organization_id, legal_name, cui)
values ('c1c1c1c1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Client of A', '1590082');
insert into public.client_participants (organization_id, client_id, user_id, kind, full_name)
values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001', 'client_administrator', 'Ion Pop');
insert into public.impersonations (admin_user_id, target_user_id, reason)
values ('cccccccc-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001', 'reproduce a bug');

create or replace function pg_temp.act_as(user_id text, session_id text, app_metadata jsonb default '{"provider":"email"}', aal text default 'aal1')
returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', user_id, 'session_id', session_id, 'role', 'authenticated', 'aal', aal, 'app_metadata', app_metadata)::text, true);
$$;

select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000b');

select results_eq(
  $$ select access::text from public.current_membership() $$,
  $$ values ('read_only') $$,
  'the organization is read-only'
);
select is_empty(
  $$ select * from public.my_analytics_choices('app') $$,
  'a person who never chose has no choice, rather than a refusal'
);
select results_eq(
  $$ select purpose::text, granted, notice_version from public.set_analytics_choice('app', 'replay', true, '2026-12-17') $$,
  $$ values ('replay', true, '2026-12-17') $$,
  'a choice is saved while the organization is read-only, and the other purpose stays unanswered'
);
select results_eq(
  $$ select purpose::text, granted from public.set_analytics_choice('app', 'analytics', false, '2026-12-17') $$,
  $$ values ('analytics', false), ('replay', true) $$,
  'refusing one purpose leaves the other as it was'
);
select results_eq(
  $$ select purpose::text, granted from public.set_analytics_choice('app', 'replay', false, '2026-12-17') $$,
  $$ values ('analytics', false), ('replay', false) $$,
  'a withdrawal is in force at once'
);
select lives_ok(
  $$ select public.set_analytics_choice('app', 'replay', false, '2026-12-17') $$,
  'the same choice can be sent again'
);
select lives_ok(
  $$ select public.set_analytics_choice('app', 'replay', false, '2027-01-10') $$,
  'and confirmed under a newer notice'
);
select results_eq(
  $$ select granted, notice_version, chosen_at is not null from public.analytics_choices where purpose = 'replay' order by id $$,
  $$ values (true, '2026-12-17', true), (false, '2026-12-17', true), (false, '2027-01-10', true) $$,
  'every decision is kept with its notice version and time, a repeated request only once'
);
select is_empty(
  $$ select * from public.my_analytics_choices('portal') $$,
  'a choice in the app says nothing about the portal'
);
select throws_ok(
  $$ select public.set_analytics_choice('app', 'replay', true, 'latest') $$,
  '23514', null, 'a notice version is a date'
);

select throws_ok(
  $$ insert into public.analytics_choices (account_id, application, purpose, granted, notice_version)
     values ('aaaaaaaa-0000-4000-8000-000000000001', 'app', 'replay', true, '2026-12-17') $$,
  '42501', null, 'nobody writes a choice past the function, for themselves or for another'
);
select throws_ok(
  $$ update public.analytics_choices set granted = true $$,
  '42501', null, 'the history cannot be rewritten'
);
select throws_ok(
  $$ delete from public.analytics_choices $$,
  '42501', null, 'nor deleted'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000a');
select is_empty(
  $$ select * from public.analytics_choices $$,
  'the owner of the organization sees no choice of a colleague'
);

select pg_temp.act_as('cccccccc-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000c', '{"provider":"email","role":"admin"}', 'aal2');
select results_eq(
  $$ select user_id::text from public.current_membership() $$,
  $$ values ('bbbbbbbb-0000-4000-8000-000000000001') $$,
  'the admin is impersonating the specialist'
);
select is_empty(
  $$ select * from public.analytics_choices $$,
  'an impersonating admin sees no choice of the member'
);
select results_eq(
  $$ select purpose::text, granted from public.set_analytics_choice('app', 'replay', true, '2026-12-17') $$,
  $$ values ('replay', true) $$,
  'and sets only their own'
);

select pg_temp.act_as('dddddddd-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000d');
select results_eq(
  $$ select purpose::text, granted from public.set_analytics_choice('portal', 'analytics', false, '2026-12-17') $$,
  $$ values ('analytics', false) $$,
  'a participant chooses for the portal, without a membership and while the provider is read-only'
);

reset role;
select results_eq(
  $$ select account_id::text, granted from public.analytics_choices where application = 'app' and purpose = 'replay' order by id desc limit 2 $$,
  $$ values ('cccccccc-0000-4000-8000-000000000001', true), ('bbbbbbbb-0000-4000-8000-000000000001', false) $$,
  'the member''s refusal outlives the impersonation'
);

delete from auth.sessions where id = '5e550000-0000-4000-8000-00000000000d';
select pg_temp.act_as('dddddddd-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000d');
select throws_ok(
  $$ select public.set_analytics_choice('portal', 'analytics', true, '2026-12-17') $$,
  'SES01', 'session_ended', 'a token whose session ended changes nothing'
);

reset role;
select is_empty(
  $$ select r, p
     from unnest(array['anon', 'service_role']) r
     cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p
     where has_table_privilege(r, 'public.analytics_choices', p)
     union all
     select r, f::text
     from unnest(array['anon', 'service_role']) r
     cross join unnest(array[
       'public.my_analytics_choices(public.analytics_application)'::regprocedure,
       'public.set_analytics_choice(public.analytics_application, public.analytics_purpose, boolean, text)'::regprocedure
     ]) f
     where has_function_privilege(r, f, 'EXECUTE') $$,
  'neither an anonymous caller nor the secret key, which the admin area uses, reads or writes choices'
);

delete from auth.users where id = 'dddddddd-0000-4000-8000-000000000001';
select is_empty(
  $$ select 1 from public.analytics_choices where account_id = 'dddddddd-0000-4000-8000-000000000001' $$,
  'the choices go with the account'
);

select * from finish();
rollback;
