begin;
select plan(6);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'specialist-a@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('cccccccc-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'outsider@test', 'x', now(), '{"provider":"email"}', '{}', now(), now());

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Org A');

insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'specialist');

create or replace function pg_temp.act_as(user_id text)
returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'app_metadata', '{"provider":"email"}'::jsonb)::text, true);
$$;

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select is(
  (
    select legal_name
    from public.create_client_with_registered_office(
      'Alfa SRL', '1590082', true, '0610', 'J40/1234/2020',
      'CJ', 'Cluj-Napoca', 'Str. Florilor 5',
      'Ion Popescu', 'Administrator', null,
      'Ana Contact', 'ana@alfa.example', '0722000111'
    )
  ),
  'Alfa SRL',
  'returns the created client row'
);

select results_eq(
  $$
    select c.legal_name, c.legal_representative_name, c.legal_representative_role,
           w.name, w.is_registered_office, w.office_has_activity, w.kind::text,
           w.county_code::text, w.locality, w.address_line
    from public.clients c
    join public.client_workplaces w on w.client_id = c.id
    where c.cui = '1590082'
  $$,
  $$
    values (
      'Alfa SRL'::text, 'Ion Popescu'::text, 'Administrator'::text,
      'Sediu social'::text, true, true, 'fixed_space'::text,
      'CJ'::text, 'Cluj-Napoca'::text, 'Str. Florilor 5'::text
    )
  $$,
  'persists the client with its representative role and active registered-office workplace'
);

select throws_ok(
  $$
    select * from public.create_client_with_registered_office(
      'Duplicat SRL', '1590082', false, null, null,
      null, null, null, null, null, null, null, null, null
    )
  $$,
  '23505',
  null,
  'propagates duplicate CUI as unique violation'
);

-- Simulate a workplace insert failure to verify no orphaned client row survives.
reset role;
create function pg_temp.fail_workplace_insert()
returns trigger language plpgsql as $$
begin
  raise exception 'simulated workplace failure' using errcode = 'P0001';
end;
$$;
create trigger fail_workplace_insert_trg
  before insert on public.client_workplaces
  for each row execute function pg_temp.fail_workplace_insert();

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select throws_ok(
  $$
    select * from public.create_client_with_registered_office(
      'Atomic SRL', '14399840', false, null, null,
      'B', 'București', 'Str. Unirii 1',
      null, null, null, null, null, null
    )
  $$,
  'P0001',
  'simulated workplace failure',
  'surfaces a workplace insert failure from the transaction'
);

select is(
  (select count(*)::integer from public.clients where cui = '14399840'),
  0,
  'a failed workplace insert leaves no orphaned client row'
);

reset role;
drop trigger fail_workplace_insert_trg on public.client_workplaces;

select pg_temp.act_as('cccccccc-0000-4000-8000-000000000003');

select throws_ok(
  $$
    select * from public.create_client_with_registered_office(
      'Outsider SRL', '14399840', false, null, null,
      null, null, null, null, null, null, null, null, null
    )
  $$,
  '42501',
  null,
  'refuses an authenticated user without an organization membership'
);

select * from finish();
rollback;
