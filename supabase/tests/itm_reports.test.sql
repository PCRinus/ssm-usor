begin;
select plan(29);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'specialist@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('cccccccc-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other-owner@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('dddddddd-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'head@test', 'x', now(), '{"provider":"email"}', '{}', now(), now());

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Org A'),
  ('22222222-0000-4000-8000-000000000002', 'Org B');

insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner'),
  ('bbbbbbbb-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'specialist'),
  ('dddddddd-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', 'specialist'),
  ('cccccccc-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000002', 'owner');

insert into public.itm_reports (id, organization_id, year, half) values
  ('b2b2b2b2-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 2026, 2);

create or replace function pg_temp.act_as(user_id text)
returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'app_metadata', '{"provider":"email"}'::jsonb)::text, true);
$$;

create or replace function pg_temp.as_postgres()
returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
$$;

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select lives_ok(
  $$ update public.organizations
     set postal_code = '300011', email = 'office@prevent.ro', trade_register_date = '2015-03-02',
         head_of_service_name = 'Ing. Mihai POPA', head_of_service_user_id = 'dddddddd-0000-4000-8000-000000000004'
     where id = '11111111-0000-4000-8000-000000000001' $$,
  'an owner fills in what the report''s header needs'
);

select throws_ok(
  $$ update public.organizations set postal_code = '30001' where id = '11111111-0000-4000-8000-000000000001' $$,
  '23514', null, 'a postal code has six digits'
);

select throws_ok(
  $$ update public.organizations set email = 'office' where id = '11111111-0000-4000-8000-000000000001' $$,
  '23514', null, 'the e-mail is an address'
);

select throws_ok(
  $$ update public.organizations set head_of_service_name = 'x' where id = '11111111-0000-4000-8000-000000000001' $$,
  '23514', null, 'the head''s name has at least 2 characters'
);

select throws_ok(
  $$ update public.organizations set head_of_service_user_id = 'cccccccc-0000-4000-8000-000000000003'
     where id = '11111111-0000-4000-8000-000000000001' $$,
  '23514', 'The head of the service must be a member of the organization.',
  'a member of another organization cannot be the head of the service'
);

select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000002');

select is_empty(
  $$ update public.organizations set head_of_service_name = null
     where id = '11111111-0000-4000-8000-000000000001' returning id $$,
  'a specialist changes none of it'
);

select pg_temp.as_postgres();

delete from public.organization_members where user_id = 'dddddddd-0000-4000-8000-000000000004';

select results_eq(
  $$ select head_of_service_name, head_of_service_user_id from public.organizations where id = '11111111-0000-4000-8000-000000000001' $$,
  $$ values ('Ing. Mihai POPA', null::uuid) $$,
  'removing the membership clears the link and keeps the name'
);

insert into public.organization_members (user_id, organization_id, role) values
  ('dddddddd-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', 'specialist');
update public.organizations set head_of_service_user_id = 'dddddddd-0000-4000-8000-000000000004'
where id = '11111111-0000-4000-8000-000000000001';
delete from auth.users where id = 'dddddddd-0000-4000-8000-000000000004';

select results_eq(
  $$ select head_of_service_name, head_of_service_user_id from public.organizations where id = '11111111-0000-4000-8000-000000000001' $$,
  $$ values ('Ing. Mihai POPA', null::uuid) $$,
  'so does deleting the account'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select lives_ok(
  $$ insert into public.itm_reports (id, organization_id, year, half, format)
     values ('a1a1a1a1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 2026, 2, 'timis') $$,
  'an owner starts a report'
);

select is(
  (select created_by from public.itm_reports where id = 'a1a1a1a1-0000-4000-8000-000000000001'),
  'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
  'and is recorded as its author'
);

select throws_ok(
  $$ insert into public.itm_reports (organization_id, year, half) values ('11111111-0000-4000-8000-000000000001', 2026, 2) $$,
  '23505', null, 'one report per semester'
);

select throws_ok(
  $$ insert into public.itm_reports (organization_id, year, half) values ('11111111-0000-4000-8000-000000000001', 2026, 3) $$,
  '23514', null, 'a year has two halves'
);

select throws_ok(
  $$ insert into public.itm_reports (organization_id, year, half) values ('22222222-0000-4000-8000-000000000002', 2026, 1) $$,
  '42501', null, 'nor for another organization'
);

select lives_ok(
  $$ update public.itm_reports
     set report_number = '412', report_date = '2027-01-12',
         overrides = '{"rows": {}, "cells": {}}'
     where id = 'a1a1a1a1-0000-4000-8000-000000000001' $$,
  'an owner types the outgoing number and overrides cells'
);

select throws_ok(
  $$ update public.itm_reports set overrides = '[]' where id = 'a1a1a1a1-0000-4000-8000-000000000001' $$,
  '23514', null, 'overrides are an object'
);

select throws_ok(
  $$ update public.itm_reports set sent_on = '2027-01-14' where id = 'a1a1a1a1-0000-4000-8000-000000000001' $$,
  '23514', null, 'a report is frozen when it is marked sent'
);

select throws_ok(
  $$ update public.itm_reports set frozen = '{}' where id = 'a1a1a1a1-0000-4000-8000-000000000001' $$,
  '23514', null, 'frozen values carry the time they were frozen'
);

select throws_ok(
  $$ update public.itm_reports set frozen = '{}', frozen_at = now(), sent_on = '2026-12-31'
     where id = 'a1a1a1a1-0000-4000-8000-000000000001' $$,
  '23514', null, 'a report is not sent before its semester ends'
);

select throws_ok(
  $$ update public.itm_reports set itm_registration_number = '8812' where id = 'a1a1a1a1-0000-4000-8000-000000000001' $$,
  '23514', null, 'the ITM''s number comes with the day it was sent'
);

select lives_ok(
  $$ update public.itm_reports
     set frozen = '{}', frozen_at = now(), sent_on = '2027-01-14', itm_registration_number = '8812'
     where id = 'a1a1a1a1-0000-4000-8000-000000000001' $$,
  'an owner marks the report sent'
);

select throws_ok(
  $$ update public.itm_reports set year = 2025 where id = 'a1a1a1a1-0000-4000-8000-000000000001' $$,
  '42501', null, 'the semester of a report stays'
);

select throws_ok(
  $$ delete from public.itm_reports where id = 'a1a1a1a1-0000-4000-8000-000000000001' $$,
  '42501', null, 'nor is a report deleted'
);

select is_empty(
  $$ select id from public.itm_reports where organization_id = '22222222-0000-4000-8000-000000000002' $$,
  'an owner sees no other organization''s report'
);

select is_empty(
  $$ update public.itm_reports set report_number = '1' where id = 'b2b2b2b2-0000-4000-8000-000000000001' returning id $$,
  'nor changes one'
);

select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000002');

select is_empty(
  $$ select id from public.itm_reports $$,
  'a specialist sees no report'
);

select is_empty(
  $$ update public.itm_reports set report_number = '1' returning id $$,
  'nor changes one'
);

select throws_ok(
  $$ insert into public.itm_reports (organization_id, year, half) values ('11111111-0000-4000-8000-000000000001', 2026, 1) $$,
  '42501', null, 'nor starts one'
);

select pg_temp.as_postgres();

select results_eq(
  $$ select action, organization_id, details from audit.events
     where table_name = 'itm_reports' and row_id = 'a1a1a1a1-0000-4000-8000-000000000001' and 'sent_on' = any (changed_columns) $$,
  $$ values ('update', '11111111-0000-4000-8000-000000000001'::uuid, '{"sent_on": [null, "2027-01-14"]}'::jsonb) $$,
  'marking it sent is in the audit log, under the organization'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('eeeeeeee-0000-4000-8000-000000000005', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'head-b@test', 'x', now(), '{"provider":"email"}', '{}', now(), now());
insert into public.organization_members (user_id, organization_id, role) values
  ('eeeeeeee-0000-4000-8000-000000000005', '22222222-0000-4000-8000-000000000002', 'specialist');
update public.organizations set head_of_service_name = 'Ana Pop', head_of_service_user_id = 'eeeeeeee-0000-4000-8000-000000000005'
where id = '22222222-0000-4000-8000-000000000002';

select lives_ok(
  $$ delete from public.organizations where id = '22222222-0000-4000-8000-000000000002' $$,
  'an organization with a linked head and a report is deleted, its members and reports with it'
);

select * from finish();
rollback;
