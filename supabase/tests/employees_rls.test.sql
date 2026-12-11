begin;
select plan(28);

-- Fixtures: two organizations with one member and one client each, plus an archived client in A.
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner-a@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'specialist-b@test', 'x', now(), '{"provider":"email"}', '{}', now(), now());

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Org A'),
  ('22222222-0000-4000-8000-000000000002', 'Org B');

insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner'),
  ('bbbbbbbb-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000002', 'specialist');

insert into public.clients (id, organization_id, legal_name, cui, archived_at) values
  ('c1c1c1c1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Client of A', '1590082', null),
  ('c1c1c1c1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'Archived of A', '22', now()),
  ('c2c2c2c2-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'Client of B', '5022670', null);

insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at, cnp, employee_number) values
  ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Popescu', 'Ion', 'Sudor', '2020-03-01', '1900101400127', 'A-1'),
  ('22222222-0000-4000-8000-000000000002', 'c2c2c2c2-0000-4000-8000-000000000001', 'Ionescu', 'Maria', 'Contabil', '2021-06-15', null, null);

create or replace function pg_temp.act_as(user_id text, app_metadata jsonb)
returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'app_metadata', app_metadata)::text, true);
$$;

select throws_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at)
     values ('11111111-0000-4000-8000-000000000001', 'c2c2c2c2-0000-4000-8000-000000000001', 'Cross', 'Org', 'Sudor', '2020-01-01') $$,
  '23503',
  null,
  'an employee cannot reference a client of another organization even with matching organization_id'
);

select throws_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at, status)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'No', 'Date', 'Sudor', '2020-01-01', 'terminated') $$,
  '23514',
  null,
  'a terminated employee needs a termination date'
);

select throws_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at, cnp)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Bad', 'Cnp', 'Sudor', '2020-01-01', '123') $$,
  '23514',
  null,
  'the CNP must have thirteen digits'
);

insert into public.client_workplaces (id, organization_id, client_id, name) values
  ('d2d2d2d2-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'c2c2c2c2-0000-4000-8000-000000000001', 'Sediu B');

select throws_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at, workplace_id)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Other', 'Site', 'Sudor', '2020-01-01', 'd2d2d2d2-0000-4000-8000-000000000001') $$,
  '23503',
  null,
  'an employee cannot work at a workplace of another client'
);

select throws_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at, commute_minutes)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Negative', 'Commute', 'Sudor', '2020-01-01', -1) $$,
  '23514',
  null,
  'a commute lasts between 0 and 600 minutes'
);

select lives_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at, commute_minutes)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'No', 'Commute', 'Sudor', '2020-01-01', 0) $$,
  'a worker who does not commute has 0 minutes'
);
delete from public.employees where last_name = 'No' and first_name = 'Commute';

select throws_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at, qualification)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Blank', 'Qualification', 'Sudor', '2020-01-01', '   ') $$,
  '23514',
  null,
  'a qualification is not blank'
);

select throws_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at, residence_address)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Blank', 'Residence', 'Sudor', '2020-01-01', '   ') $$,
  '23514',
  null,
  'a residence address is not blank'
);

select throws_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at, commute_means)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Unknown', 'Means', 'Sudor', '2020-01-01', '{on_foot,ferry}') $$,
  '23514',
  null,
  'a commute means is one of the codes'
);

select throws_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at, commute_means_other)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Blank', 'Means', 'Sudor', '2020-01-01', '  ') $$,
  '23514',
  null,
  'a commute means typed apart is not blank'
);

-- Organization B's client row, to hand to the headcount as someone who cannot read it.
create temp table b_client as select * from public.clients where id = 'c2c2c2c2-0000-4000-8000-000000000001';
grant select on b_client to authenticated;

-- Owner A -------------------------------------------------------------------------
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001', '{"provider":"email"}');

select results_eq(
  $$ select last_name from public.employees order by last_name $$,
  $$ values ('Popescu') $$,
  'a member sees only employees of their organization'
);

select is(
  (select public.current_employee_count(c) from public.clients c where c.id = 'c1c1c1c1-0000-4000-8000-000000000001'),
  1,
  'a client''s headcount counts its current employees'
);

select is(
  (select public.current_employee_count(row(b.*)::public.clients) from b_client b),
  0,
  'the headcount of another organization''s client counts nothing the caller cannot see'
);

select lives_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Nou', 'Angajat', 'Operator', '2026-09-01') $$,
  'a member can add an employee to an active client of their organization'
);

select throws_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at)
     values ('22222222-0000-4000-8000-000000000002', 'c2c2c2c2-0000-4000-8000-000000000001', 'Sneaky', 'One', 'Operator', '2026-09-01') $$,
  '42501',
  null,
  'a member cannot add an employee to a client of another organization'
);

select throws_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000002', 'Late', 'Joiner', 'Operator', '2026-09-01') $$,
  'CLA01',
  null,
  'a member cannot add an employee to an archived client'
);

select throws_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at, cnp)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Dublu', 'Cnp', 'Operator', '2026-09-01', '1900101400127') $$,
  '23505',
  null,
  'the CNP is unique within a client'
);

select throws_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at, employee_number)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Dublu', 'Marca', 'Operator', '2026-09-01', 'A-1') $$,
  '23505',
  null,
  'the employee number is unique within a client'
);

select lives_ok(
  $$ update public.employees set archived_at = now() where employee_number = 'A-1' $$,
  'a member can archive an employee'
);

select lives_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at, cnp, employee_number)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Din nou', 'Ion', 'Sudor', '2026-09-01', '1900101400127', 'A-1') $$,
  'archiving releases the CNP and the employee number'
);

select lives_ok(
  $$ update public.employees set status = 'terminated', terminated_at = '2026-09-10' where last_name = 'Nou' $$,
  'a member can mark their employee as former with a leave date'
);

select throws_ok(
  $$ update public.employees set terminated_at = '2020-01-01' where last_name = 'Nou' $$,
  '23514',
  null,
  'the leave date cannot precede the hire date'
);

select lives_ok(
  $$ update public.employees set status = 'active', terminated_at = null where last_name = 'Nou' $$,
  'a member can reactivate a former employee'
);

select lives_ok(
  $$ update public.employees set status = 'terminated', terminated_at = '2026-09-20' where last_name = 'Din nou' $$,
  'a member can mark the holder of a CNP and an employee number as former'
);

select lives_ok(
  $$ insert into public.employees (organization_id, client_id, last_name, first_name, job_title, hired_at, cnp, employee_number)
     values ('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Revenit', 'Ion', 'Sudor', '2026-10-01', '1900101400127', 'A-1') $$,
  'a rehire after a gap takes the CNP and the employee number of the former employment'
);

select throws_like(
  $$ update public.employees set status = 'active', terminated_at = null where last_name = 'Din nou' $$,
  '%employees_client_cnp_key%',
  'a former employment cannot be reactivated while a current one holds its CNP'
);

update public.employees set cnp = null where last_name = 'Revenit';

select throws_like(
  $$ update public.employees set status = 'active', terminated_at = null where last_name = 'Din nou' $$,
  '%employees_client_employee_number_key%',
  'a former employment cannot be reactivated while a current one holds its employee number'
);

select throws_ok(
  $$ update public.employees set organization_id = '22222222-0000-4000-8000-000000000002' where last_name = 'Nou' $$,
  '42501',
  null,
  'a member cannot move an employee to another organization'
);

select * from finish();
rollback;
