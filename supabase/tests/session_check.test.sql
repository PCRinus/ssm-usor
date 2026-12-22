begin;
select plan(18);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('bbbbbbbb-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'stranger@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('cccccccc-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@test', 'x', now(), '{"provider":"email","role":"admin"}', '{}', now(), now()),
  ('dddddddd-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'worker@example.com', 'x', now(), '{"provider":"email"}', '{}', now(), now());

insert into auth.sessions (id, user_id, not_after) values
  ('5e550000-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-000000000001', null),
  ('5e550000-0000-4000-8000-00000000000b', 'bbbbbbbb-0000-4000-8000-000000000001', null),
  ('5e550000-0000-4000-8000-00000000000c', 'cccccccc-0000-4000-8000-000000000001', null),
  ('5e550000-0000-4000-8000-00000000000d', 'dddddddd-0000-4000-8000-000000000001', null),
  ('5e550000-0000-4000-8000-0000000000e0', 'aaaaaaaa-0000-4000-8000-000000000001', now() - interval '1 minute');

insert into public.organizations (id, name) values ('11111111-0000-4000-8000-000000000001', 'Org A');
insert into public.organization_members (user_id, organization_id, role)
values ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner');
insert into public.clients (id, organization_id, legal_name, cui)
values ('c1c1c1c1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Client of A', '1590082');
insert into public.client_participants (organization_id, client_id, user_id, kind, full_name)
values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001', 'client_administrator', 'Ion Pop');
insert into public.impersonations (admin_user_id, target_user_id, reason)
values ('cccccccc-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'reproduce a bug');

create or replace function pg_temp.act_as(user_id text, session_id text, app_metadata jsonb default '{"provider":"email"}', aal text default 'aal1')
returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', user_id, 'session_id', session_id, 'role', 'authenticated', 'aal', aal, 'app_metadata', app_metadata)::text, true);
$$;

-- A member ---------------------------------------------------------------------------
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000a');

select results_eq(
  $$ select organization_id::text, role::text from public.current_membership() $$,
  $$ values ('11111111-0000-4000-8000-000000000001', 'owner') $$,
  'a member with a live session gets the membership'
);

select is(public.session_is_active(), true, 'a session that exists is active');

-- Sign-out deletes the session; the token outlives it until it expires.
reset role;
delete from auth.sessions where id = '5e550000-0000-4000-8000-00000000000a';
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000a');

select throws_ok(
  $$ select * from public.current_membership() $$,
  'SES01',
  'session_ended',
  'a token whose session was deleted gets no membership, and an error unlike no membership'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-0000000000e0');

select throws_ok(
  $$ select * from public.current_membership() $$,
  'SES01',
  'session_ended',
  'a session past its time box counts as ended'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000b');

select throws_ok(
  $$ select * from public.current_membership() $$,
  'SES01',
  'session_ended',
  'a session of another account does not count'
);

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

select throws_ok(
  $$ select * from public.current_membership() $$,
  'SES01',
  'session_ended',
  'a token without a session id gets no membership'
);

-- An account without a membership --------------------------------------------------
select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000b');

select is_empty(
  $$ select * from public.current_membership() $$,
  'an account without a membership and with a live session gets no rows, not the error'
);

-- An impersonating admin: the session checked is the admin's own ---------------------
select pg_temp.act_as('cccccccc-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000c', '{"provider":"email","role":"admin"}', 'aal2');

select results_eq(
  $$ select user_id::text, role::text from public.current_membership() $$,
  $$ values ('aaaaaaaa-0000-4000-8000-000000000001', 'owner') $$,
  'an impersonating admin with a live session acts as the member, whose own session has ended'
);

reset role;
delete from auth.sessions where id = '5e550000-0000-4000-8000-00000000000c';
select pg_temp.act_as('cccccccc-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000c', '{"provider":"email","role":"admin"}', 'aal2');

select throws_ok(
  $$ select * from public.current_membership() $$,
  'SES01',
  'session_ended',
  'an impersonating admin who signed out gets no membership'
);

-- A participant on the portal ----------------------------------------------------------
select pg_temp.act_as('dddddddd-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000d');

select results_eq(
  $$ select client_name from public.current_participations() $$,
  $$ values ('Client of A') $$,
  'a participant with a live session gets the participations'
);

reset role;
insert into public.clients (id, organization_id, legal_name, cui) values
  ('c1c1c1c1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'Second client of A', '1590083'),
  ('c1c1c1c1-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', 'Third client of A', '1590084');
insert into public.participant_invitations (organization_id, client_id, kind, full_name, channel, address)
values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000002', 'client_administrator', 'Ion Pop', 'email', 'worker@example.com');
select pg_temp.act_as('dddddddd-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000d');

select results_eq(
  $$ select client_name from public.resolve_participations() $$,
  $$ values ('Client of A'), ('Second client of A') $$,
  'a participant invited to another client gets both participations in the call that accepts it'
);

reset role;
insert into public.participant_invitations (organization_id, client_id, kind, full_name, channel, address)
values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000003', 'client_administrator', 'Ion Pop', 'email', 'worker@example.com');
delete from auth.sessions where id = '5e550000-0000-4000-8000-00000000000d';
select pg_temp.act_as('dddddddd-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000d');

select throws_ok(
  $$ select * from public.current_participations() $$,
  'SES01',
  'session_ended',
  'a participant who signed out gets no participations'
);

select throws_ok(
  $$ select * from public.resolve_participations() $$,
  'SES01',
  'session_ended',
  'nor through the call the portal makes'
);
reset role;
select is(
  (select accepted_at from public.participant_invitations where client_id = 'c1c1c1c1-0000-4000-8000-000000000003'),
  null,
  'which leaves an open invitation open'
);
select pg_temp.act_as('dddddddd-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-00000000000d');

select is(public.session_is_active(), false, 'a deleted session is not active');

-- Supabase Auth refused a banned or soft-deleted account whose session was still there.
reset role;
insert into auth.sessions (id, user_id) values ('5e550000-0000-4000-8000-0000000000b2', 'bbbbbbbb-0000-4000-8000-000000000001');
update auth.users set banned_until = now() + interval '1 day' where id = 'bbbbbbbb-0000-4000-8000-000000000001';
select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-0000000000b2');

select is(public.session_is_active(), false, 'a banned account has no active session');

reset role;
update auth.users set banned_until = now() - interval '1 day' where id = 'bbbbbbbb-0000-4000-8000-000000000001';
select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-0000000000b2');

select is(public.session_is_active(), true, 'a ban that has run out no longer counts');

reset role;
update auth.users set deleted_at = now() where id = 'bbbbbbbb-0000-4000-8000-000000000001';
select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000001', '5e550000-0000-4000-8000-0000000000b2');

select throws_ok(
  $$ select * from public.current_membership() $$,
  'SES01',
  'session_ended',
  'a soft-deleted account gets no membership'
);

select * from finish();
rollback;
