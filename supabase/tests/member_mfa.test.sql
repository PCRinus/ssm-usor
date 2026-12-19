begin;
select plan(19);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000011', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'unenrolled@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('aaaaaaaa-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000000', 'authenticated', 'authenticated', 'enrolled@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('aaaaaaaa-0000-4000-8000-000000000013', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'unverified@test', 'x', now(), '{"provider":"email"}', '{}', now(), now());

insert into auth.sessions (id, user_id, not_after) values
  ('5e550000-0000-4000-8000-000000000011', 'aaaaaaaa-0000-4000-8000-000000000011', null),
  ('5e550000-0000-4000-8000-000000000012', 'aaaaaaaa-0000-4000-8000-000000000012', null),
  ('5e550000-0000-4000-8000-000000000013', 'aaaaaaaa-0000-4000-8000-000000000013', null);

insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values
  ('f0000000-0000-4000-8000-000000000012', 'aaaaaaaa-0000-4000-8000-000000000012', 'SSM Ușor', 'totp', 'verified', now(), now(), 'JBSWY3DPEHPK3PXP'),
  ('f0000000-0000-4000-8000-000000000013', 'aaaaaaaa-0000-4000-8000-000000000013', 'SSM Ușor', 'totp', 'unverified', now(), now(), 'JBSWY3DPEHPK3PXP');

insert into public.organizations (id, name) values ('11111111-0000-4000-8000-000000000011', 'Org MFA');
insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000011', '11111111-0000-4000-8000-000000000011', 'owner'),
  ('aaaaaaaa-0000-4000-8000-000000000012', '11111111-0000-4000-8000-000000000011', 'specialist'),
  ('aaaaaaaa-0000-4000-8000-000000000013', '11111111-0000-4000-8000-000000000011', 'specialist');
insert into public.profiles (user_id, full_name) values
  ('aaaaaaaa-0000-4000-8000-000000000011', 'Unenrolled User'),
  ('aaaaaaaa-0000-4000-8000-000000000012', 'Enrolled User');
insert into public.clients (id, organization_id, legal_name, cui) values
  ('c1c1c1c1-0000-4000-8000-000000000011', '11111111-0000-4000-8000-000000000011', 'Client MFA SRL', '1590082');
insert into public.client_participants (organization_id, client_id, user_id, kind, full_name) values
  ('11111111-0000-4000-8000-000000000011', 'c1c1c1c1-0000-4000-8000-000000000011', 'aaaaaaaa-0000-4000-8000-000000000012', 'client_administrator', 'Enrolled User');
insert into public.analytics_choices (account_id, application, purpose, granted, notice_version) values
  ('aaaaaaaa-0000-4000-8000-000000000012', 'app', 'analytics', true, '2026-12-17'),
  ('aaaaaaaa-0000-4000-8000-000000000012', 'portal', 'analytics', false, '2026-12-17');
insert into public.setup_step_skips (user_id, step) values
  ('aaaaaaaa-0000-4000-8000-000000000012', 'client');

create or replace function pg_temp.act_as(user_id text, session_id text, aal text default 'aal1')
returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', user_id, 'session_id', session_id, 'role', 'authenticated', 'aal', aal)::text, true);
$$;

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000011', '5e550000-0000-4000-8000-000000000011', 'aal1');
select is(public.member_mfa_satisfied(), true, 'unenrolled member satisfies MFA at aal1');
select results_eq(
  $$ select role::text from public.current_membership() $$,
  $$ values ('owner') $$,
  'unenrolled member reads membership at aal1'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000013', '5e550000-0000-4000-8000-000000000013', 'aal1');
select is(public.member_mfa_satisfied(), true, 'unverified factor does not block aal1');

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000012', '5e550000-0000-4000-8000-000000000012', 'aal1');
select is(public.member_mfa_satisfied(), false, 'enrolled member fails MFA check at aal1');
select throws_ok(
  $$ select * from public.current_membership() $$,
  'MFA01',
  'aal2_required',
  'enrolled member at aal1 gets MFA01 from current_membership'
);
select is(public.current_organization_id(), null, 'enrolled member at aal1 gets null current_organization_id');
select is_empty(
  $$ select id from public.clients $$,
  'enrolled member at aal1 reads no clients under RLS'
);
select is_empty(
  $$ select user_id from public.profiles $$,
  'enrolled member at aal1 reads no profiles under RLS'
);
select is_empty(
  $$ select step from public.setup_step_skips $$,
  'enrolled member at aal1 reads no setup_step_skips under RLS'
);
select throws_ok(
  $$ insert into public.setup_step_skips (user_id, step) values ('aaaaaaaa-0000-4000-8000-000000000012', 'training') $$,
  '42501',
  null,
  'enrolled member at aal1 cannot insert setup_step_skips under RLS'
);
delete from public.setup_step_skips where step = 'client';
select throws_ok(
  $$ select * from public.set_analytics_choice('app', 'analytics', false, '2026-12-17') $$,
  'MFA01',
  'aal2_required',
  'enrolled member at aal1 cannot change app analytics choices'
);
select results_eq(
  $$ select application::text from public.analytics_choices $$,
  $$ values ('portal') $$,
  'direct analytics_choices SELECT hides app rows at aal1 while keeping portal rows'
);
select is_empty(
  $$ select * from public.my_analytics_choices('app') $$,
  'my_analytics_choices(app) returns no rows at aal1'
);
select results_eq(
  $$ select purpose::text from public.my_analytics_choices('portal') $$,
  $$ values ('analytics') $$,
  'my_analytics_choices(portal) stays available at aal1'
);
select results_eq(
  $$ select client_name from public.current_participations() $$,
  $$ values ('Client MFA SRL') $$,
  'portal participations stay available at aal1'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000012', '5e550000-0000-4000-8000-000000000012', 'aal2');
select is(public.member_mfa_satisfied(), true, 'enrolled member satisfies MFA at aal2');
select results_eq(
  $$ select role::text from public.current_membership() $$,
  $$ values ('specialist') $$,
  'enrolled member reads membership at aal2'
);
select results_eq(
  $$ select step from public.setup_step_skips $$,
  $$ values ('client') $$,
  'enrolled member reads surviving setup_step_skips at aal2 after aal1 delete was blocked'
);
select results_eq(
  $$ select application::text from public.analytics_choices order by application $$,
  $$ values ('app'), ('portal') $$,
  'direct analytics_choices SELECT returns app and portal rows at aal2'
);

select * from finish();
rollback;
