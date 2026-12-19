begin;
select plan(12);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('bbbbbbbb-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000000', 'authenticated', 'authenticated', 'admin-reset@test', 'x', now(), '{"provider":"email","role":"admin"}', '{}', now(), now()),
  ('bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000000', 'authenticated', 'authenticated', 'member-mfa@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('bbbbbbbb-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000000', 'authenticated', 'authenticated', 'member-plain@test', 'x', now(), '{"provider":"email"}', '{}', now(), now());

insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values
  ('f1000000-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'SSM Ușor', 'totp', 'verified', now(), now(), 'JBSWY3DPEHPK3PXP');

insert into public.organizations (id, name) values ('22222222-0000-4000-8000-000000000001', 'Org Recovery');
insert into public.organization_members (user_id, organization_id, role) values
  ('bbbbbbbb-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000001', 'owner'),
  ('bbbbbbbb-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000001', 'specialist');

select results_eq(
  $$ select email, has_mfa from public.admin_list_members('member-', 10, 0) order by email $$,
  $$ values ('member-mfa@test'::text, true), ('member-plain@test'::text, false) $$,
  'admin_list_members reports verified MFA status'
);

select results_eq(
  $$ select remaining from public.replace_mfa_recovery_codes('bbbbbbbb-0000-4000-8000-000000000002', array['hash-1', 'hash-2', 'hash-3']) $$,
  $$ values (3) $$,
  'replace_mfa_recovery_codes stores hashed codes'
);

select results_eq(
  $$ select remaining from public.mfa_recovery_status('bbbbbbbb-0000-4000-8000-000000000002') $$,
  $$ values (3) $$,
  'mfa_recovery_status reports unused count'
);

select results_eq(
  $$ select status, remaining from public.consume_mfa_recovery_code('bbbbbbbb-0000-4000-8000-000000000002', 'hash-1') $$,
  $$ values ('consumed'::text, 2) $$,
  'consume_mfa_recovery_code burns a valid code once'
);

select results_eq(
  $$ select status, remaining from public.consume_mfa_recovery_code('bbbbbbbb-0000-4000-8000-000000000002', 'hash-1') $$,
  $$ values ('invalid'::text, 2) $$,
  'a burned recovery code cannot be reused'
);

select public.consume_mfa_recovery_code('bbbbbbbb-0000-4000-8000-000000000002', 'wrong-2');
select public.consume_mfa_recovery_code('bbbbbbbb-0000-4000-8000-000000000002', 'wrong-3');
select public.consume_mfa_recovery_code('bbbbbbbb-0000-4000-8000-000000000002', 'wrong-4');
select public.consume_mfa_recovery_code('bbbbbbbb-0000-4000-8000-000000000002', 'wrong-5');

select results_eq(
  $$ select status, retry_after_seconds > 0 from public.consume_mfa_recovery_code('bbbbbbbb-0000-4000-8000-000000000002', 'hash-2') $$,
  $$ values ('rate_limited'::text, true) $$,
  'five failed attempts rate-limit subsequent recovery checks'
);

select public.clear_mfa_recovery_codes('bbbbbbbb-0000-4000-8000-000000000002');
select results_eq(
  $$ select remaining from public.mfa_recovery_status('bbbbbbbb-0000-4000-8000-000000000002') $$,
  $$ values (0) $$,
  'clear_mfa_recovery_codes removes all codes and attempts'
);

select throws_ok(
  $$ insert into public.mfa_resets (admin_user_id, target_user_id, reason, factors_removed)
     values ('bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001', 'self', 1) $$,
  '23514',
  null,
  'mfa_resets rejects resetting your own account'
);

select throws_ok(
  $$ insert into public.mfa_resets (admin_user_id, target_user_id, reason, factors_removed)
     values ('bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', '   ', 1) $$,
  '23514',
  null,
  'mfa_resets requires a non-blank reason'
);

insert into public.mfa_resets (admin_user_id, target_user_id, reason, factors_removed)
values ('bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'Lost phone verified via support ticket #42', 1);

select results_eq(
  $$ select action, actor_id, impersonating_user_id, details ->> 'reason'
     from audit.events
     where table_name = 'mfa_resets' and action = 'mfa_reset' $$,
  $$ values ('mfa_reset'::text, 'bbbbbbbb-0000-4000-8000-000000000001'::uuid, 'bbbbbbbb-0000-4000-8000-000000000002'::uuid, 'Lost phone verified via support ticket #42'::text) $$,
  'mfa_resets records an audit.events row'
);

set local role authenticated;
select throws_ok(
  $$ select * from public.mfa_recovery_codes $$,
  '42501',
  null,
  'authenticated role cannot read mfa_recovery_codes'
);
select throws_ok(
  $$ select * from public.mfa_resets $$,
  '42501',
  null,
  'authenticated role cannot read mfa_resets'
);

select * from finish();
rollback;
