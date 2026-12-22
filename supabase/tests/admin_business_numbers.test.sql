begin;
select plan(20);

-- Whatever the database already holds stays out of the totals.
insert into public.subscription_changes (organization_id, source, change, details)
select id, 'workflow', 'trial_extended', '{"tester": true}' from public.organizations;
create temporary table earlier as select count(*)::int as organizations from public.organizations;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select v.id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v.email, '', now(), v.app_metadata::jsonb, '{}', now(), now()
from (values
  ('eeeeeeee-0000-4000-8000-0000000000d1', 'admin-numbers@example.com', '{"provider":"email","role":"admin"}'),
  ('aaaaaaaa-0000-4000-8000-0000000000d1', 'member-numbers@example.com', '{"provider":"email"}'),
  ('dddddddd-0000-4000-8000-0000000000d1', 'ion-numbers@example.com', '{"provider":"email"}'),
  ('dddddddd-0000-4000-8000-0000000000d2', 'hr-numbers@example.com', '{"provider":"email"}'),
  ('dddddddd-0000-4000-8000-0000000000d3', 'tester-numbers@example.com', '{"provider":"email"}')
) as v (id, email, app_metadata);

insert into public.organizations (id, name, created_at)
select ('11111111-0000-4000-8000-0000000000' || n)::uuid, name, now() - age
from (values
  ('d1', 'Paying', interval '70 days'),
  ('d2', 'On trial', interval '10 days'),
  ('d3', 'Trial over', interval '22 days'),
  ('d4', 'Paid late', interval '54 days'),
  ('d5', 'Canceled', interval '95 days'),
  ('d6', 'Paid on the third day', interval '12 days'),
  ('d7', 'Paid early, trial due by now', interval '30 days'),
  ('d8', 'Just signed up', interval '3 days'),
  ('d9', 'Never on trial', interval '60 days'),
  ('e1', 'Tester', interval '10 days'),
  ('e2', 'Once a tester', interval '10 days'),
  ('e3', 'Of an admin', interval '10 days'),
  ('e4', 'Without a subscription', interval '10 days')
) as v (n, name, age);

insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-0000000000d1', '11111111-0000-4000-8000-0000000000d2', 'owner'),
  ('eeeeeeee-0000-4000-8000-0000000000d1', '11111111-0000-4000-8000-0000000000e3', 'owner');

insert into public.subscriptions (organization_id, created_at, plan, status, trial_ends_at, access_until, first_paid_at, tester_allowances)
select o.id, o.created_at, plan::public.subscription_plan, status::public.subscription_status,
  now() + trial_end, now() + interval '30 days', now() + paid, tester
from (values
  ('d1', 'start', 'active', interval '-56 days', interval '-56 days' + interval '2 hours', false),
  ('d2', 'profesional', 'trialing', interval '4 days', null, false),
  ('d3', 'profesional', 'trialing', interval '-8 days', null, false),
  ('d4', 'profesional', 'past_due', interval '-40 days', interval '-20 days', false),
  ('d5', 'start', 'canceled', interval '-81 days', null, false),
  ('d6', 'start', 'active', interval '-9 days', interval '-9 days', false),
  ('d7', 'start', 'active', interval '-27 days', interval '-27 days', false),
  ('d8', 'profesional', 'trialing', interval '11 days', null, false),
  ('d9', 'start', 'active', null, interval '-30 days', false),
  ('e1', 'profesional', 'trialing', interval '4 days', null, true),
  ('e2', 'profesional', 'active', interval '-20 days', interval '-20 days', false),
  ('e3', 'profesional', 'trialing', interval '4 days', null, false)
) as v (n, plan, status, trial_end, paid, tester)
join public.organizations o on o.id = ('11111111-0000-4000-8000-0000000000' || n)::uuid;

insert into public.subscription_changes (organization_id, source, change, details) values
  ('11111111-0000-4000-8000-0000000000e2', 'workflow', 'trial_extended', '{"tester": true}');

insert into audit.events (action, table_name, organization_id, occurred_at, details, actor_id, impersonating_user_id, source)
select 'insert', table_name, ('11111111-0000-4000-8000-0000000000' || n)::uuid, now() - age, details::jsonb, actor::uuid, impersonating::uuid, 'user'
from (values
  ('d1', 'document_revisions', interval '69 days', null, null, null),
  ('d1', 'document_revisions', interval '45 days', null, null, null),
  ('d1', 'document_revisions', interval '5 days', null, null, null),
  ('d1', 'training_signatures', interval '45 days', '{"method": [null, "paper"]}', null, null),
  ('d2', 'document_revisions', interval '9 days', null, null, null),
  ('d3', 'document_revisions', interval '11 days', null, null, null),
  ('d3', 'document_revisions', interval '19 days', null, 'eeeeeeee-0000-4000-8000-0000000000d1', null),
  -- Marked by the log itself: whoever acted is no admin any more.
  ('d3', 'document_revisions', interval '18 days', null, 'dddddddd-0000-4000-8000-0000000000d2', 'aaaaaaaa-0000-4000-8000-0000000000d1'),
  ('d4', 'trainings', interval '45 days', '{"source": [null, "app"]}', 'eeeeeeee-0000-4000-8000-0000000000d1', null),
  ('d4', 'test_results', interval '45 days', '{"source": [null, "portal"]}', null, null),
  ('d4', 'test_results', interval '5 days', '{"source": [null, "paper"]}', null, null),
  ('e1', 'document_revisions', interval '5 days', null, null, null)
) as v (n, table_name, age, details, actor, impersonating);

insert into public.clients (id, organization_id, legal_name, cui, stage) values
  ('c1c1c1c1-0000-4000-8000-0000000000d1', '11111111-0000-4000-8000-0000000000d1', 'Client One', '1590082', 'client'),
  ('c1c1c1c1-0000-4000-8000-0000000000d2', '11111111-0000-4000-8000-0000000000d2', 'Client Two', '14399840', 'client'),
  ('c1c1c1c1-0000-4000-8000-0000000000e1', '11111111-0000-4000-8000-0000000000e1', 'Client Three', '14399840', 'client');

insert into public.trainings (id, organization_id, client_id, domain, phase, held_on, duration_minutes, material, trainer_name, trainer_job_title, source) values
  ('a1a1a1a1-0000-4000-8000-0000000000d1', '11111111-0000-4000-8000-0000000000d1', 'c1c1c1c1-0000-4000-8000-0000000000d1', 'ssm', 'periodic', current_date, 60, 'Instrucțiuni', 'Ana Ionescu', 'Specialist SSM', 'app'),
  ('a1a1a1a1-0000-4000-8000-0000000000d2', '11111111-0000-4000-8000-0000000000d2', 'c1c1c1c1-0000-4000-8000-0000000000d2', 'ssm', 'periodic', current_date - 3, 60, 'Instrucțiuni', 'Ana Ionescu', 'Specialist SSM', 'paper');
delete from public.trainings where id = 'a1a1a1a1-0000-4000-8000-0000000000d2';

insert into public.imports (organization_id, client_id, kind, status, into_existing_client, created_at, started_at, ready_at, confirmed_at, confirmed_by)
select ('11111111-0000-4000-8000-0000000000' || n)::uuid, ('c1c1c1c1-0000-4000-8000-0000000000' || n)::uuid, 'client', 'confirmed', true,
  now() - age, now() - age, now() - age, now() - age, confirmed_by::uuid
from (values
  ('d1', interval '45 days', null),
  ('d1', interval '2 days', 'aaaaaaaa-0000-4000-8000-0000000000d1'),
  ('d2', interval '2 days', 'eeeeeeee-0000-4000-8000-0000000000d1')
) as v (n, age, confirmed_by);

insert into public.employees (id, organization_id, client_id, last_name, first_name, job_title, hired_at)
select ('e1e1e1e1-0000-4000-8000-0000000000' || n)::uuid, ('11111111-0000-4000-8000-0000000000' || owner)::uuid,
  ('c1c1c1c1-0000-4000-8000-0000000000' || owner)::uuid, 'Popescu', 'Ion', 'Sudor', '2020-03-01'
from (values ('d1', 'd1'), ('d2', 'd1'), ('e1', 'e1')) as v (n, owner);

insert into public.client_participants (organization_id, client_id, kind, employee_id, full_name, user_id) values
  ('11111111-0000-4000-8000-0000000000d1', 'c1c1c1c1-0000-4000-8000-0000000000d1', 'employee', 'e1e1e1e1-0000-4000-8000-0000000000d1', null, 'dddddddd-0000-4000-8000-0000000000d1'),
  ('11111111-0000-4000-8000-0000000000d1', 'c1c1c1c1-0000-4000-8000-0000000000d1', 'client_administrator', null, 'Elena Radu', 'dddddddd-0000-4000-8000-0000000000d2'),
  ('11111111-0000-4000-8000-0000000000e1', 'c1c1c1c1-0000-4000-8000-0000000000e1', 'employee', 'e1e1e1e1-0000-4000-8000-0000000000e1', null, 'dddddddd-0000-4000-8000-0000000000d3');

insert into public.employee_signing_agreements (employee_id, organization_id, client_id) values
  ('e1e1e1e1-0000-4000-8000-0000000000d1', '11111111-0000-4000-8000-0000000000d1', 'c1c1c1c1-0000-4000-8000-0000000000d1');

insert into public.signing_sessions (id, account_id, place, participant_id, channel, address, code_hash, attempts, verified_at, expires_at)
select ('5e5e5e5e-0000-4000-8000-0000000000' || n)::uuid, p.user_id, 'portal', p.id, 'email', 'someone@example.com', 'hash', attempts,
  case when verified then now() end, now() + open_for
from (values
  ('01', 'd1', 1, true, interval '10 minutes'),
  ('02', 'd2', 1, true, interval '10 minutes'),
  ('03', 'd2', 1, true, interval '10 minutes'),
  ('04', 'd1', 3, false, interval '10 minutes'),
  ('05', 'd1', 1, false, interval '10 minutes'),
  ('06', 'd1', 0, false, interval '10 minutes'),
  ('07', 'd1', 0, false, interval '2 hours'),
  ('08', 'd3', 0, false, interval '10 minutes'),
  ('09', 'd1', 1, true, interval '10 minutes')
) as v (n, account, attempts, verified, open_for)
join public.client_participants p on p.user_id = ('dddddddd-0000-4000-8000-0000000000' || account)::uuid;

insert into public.signing_session_items (session_id, position, agreement_employee_id, agreement_party)
select ('5e5e5e5e-0000-4000-8000-0000000000' || n)::uuid, position, ('e1e1e1e1-0000-4000-8000-0000000000' || employee)::uuid, party
from (values
  ('01', 0, 'd1', 'employee'),
  ('02', 0, 'd1', 'employer'),
  ('02', 1, 'd2', 'employer'),
  ('03', 0, 'd2', 'employer'),
  ('04', 0, 'd1', 'employee'),
  ('05', 0, 'd1', 'employee'),
  ('06', 0, 'd1', 'employee'),
  ('07', 0, 'd1', 'employee'),
  ('08', 0, 'e1', 'employee')
) as v (n, position, employee, party);

create function pg_temp.sign_agreement(p_party text, p_session text) returns void language sql as $$
  insert into public.agreement_signatures (
    organization_id, client_id, employee_id, party, signer_account_id, signer_name, channel, address,
    code_sent_at, code_verified_at, digest_before, digest_after, certificate_serial, signing_session_id, storage_path
  )
  select '11111111-0000-4000-8000-0000000000d1', 'c1c1c1c1-0000-4000-8000-0000000000d1', 'e1e1e1e1-0000-4000-8000-0000000000d1',
    p_party, s.account_id, 'Popescu Ion', s.channel, s.address, now(), now(), 'a', 'b', '01', s.id,
    '11111111-0000-4000-8000-0000000000d1/numbers-' || p_party || '.pdf'
  from public.signing_sessions s where s.id = p_session::uuid;
$$;
-- In two statements: the employer signs only what the employee has signed.
select pg_temp.sign_agreement('employee', '5e5e5e5e-0000-4000-8000-000000000001');
select pg_temp.sign_agreement('employer', '5e5e5e5e-0000-4000-8000-000000000002');

insert into public.training_records (id, organization_id, client_id, training_id, employee_id, occupation, phase) values
  ('7a7a7a7a-0000-4000-8000-0000000000d1', '11111111-0000-4000-8000-0000000000d1', 'c1c1c1c1-0000-4000-8000-0000000000d1', 'a1a1a1a1-0000-4000-8000-0000000000d1', 'e1e1e1e1-0000-4000-8000-0000000000d1', 'Sudor', 'periodic');
insert into public.signature_requests (id, organization_id, client_id, training_record_id, slot, signer_account_id) values
  ('9a9a9a9a-0000-4000-8000-0000000000d1', '11111111-0000-4000-8000-0000000000d1', 'c1c1c1c1-0000-4000-8000-0000000000d1', '7a7a7a7a-0000-4000-8000-0000000000d1', 'trainee', 'dddddddd-0000-4000-8000-0000000000d1');
insert into public.signing_session_items (session_id, position, request_id) values
  ('5e5e5e5e-0000-4000-8000-000000000009', 0, '9a9a9a9a-0000-4000-8000-0000000000d1');
insert into public.training_signatures (
  organization_id, client_id, training_record_id, slot, request_id, method, signer_account_id, signer_name, channel, address,
  code_sent_at, code_verified_at, digest_before, digest_after, certificate_serial, signing_session_id
)
select q.organization_id, q.client_id, q.training_record_id, q.slot, q.id, 'electronic', q.signer_account_id, 'Popescu Ion',
  s.channel, s.address, now(), now(), repeat('a', 64), repeat('b', 64), '01', s.id
from public.signature_requests q, public.signing_sessions s
where q.id = '9a9a9a9a-0000-4000-8000-0000000000d1' and s.id = '5e5e5e5e-0000-4000-8000-000000000009';

-- An hour on, the codes sent now have run out, but for the one still open.
create temporary table numbers as
select public.admin_business_numbers(false, now() + interval '1 hour') as customers,
       public.admin_business_numbers(true, now() + interval '1 hour') as everyone;

create function pg_temp.feature(p_name text) returns jsonb language sql as $$
  select f - 'feature' from numbers, jsonb_array_elements(customers -> 'repeatUse') f where f ->> 'feature' = p_name;
$$;
create function pg_temp.week_total(p_key text) returns int language sql as $$
  select sum((w ->> p_key)::int)::int from numbers, jsonb_array_elements(customers -> 'newByWeek') w;
$$;

select is((select customers -> 'organizations' from numbers),
  '{"trial":2,"paying":4,"pastDue":1,"trialOver":1,"canceled":1,"noSubscription":0}'::jsonb,
  'each organization is in one state');
select is((select customers -> 'payingByPlan' from numbers), '{"start":4,"profesional":1,"enterprise":0}'::jsonb,
  'a failed renewal still counts under its plan');
select is((select (customers ->> 'tests')::int from numbers), (select organizations + 4 from earlier),
  'a tester, a former tester, an admin''s own organization and one without a subscription are tests');
select is((select (everyone #>> '{organizations,noSubscription}')::int >= 1 from numbers), true,
  'asked for, the test organizations are counted too');

select is((select jsonb_array_length(customers -> 'newByWeek') from numbers), 12, 'twelve weeks');
select is((select customers #>> '{newByWeek,11,week}' from numbers),
  to_char(date_trunc('week', (now() + interval '1 hour') at time zone 'Europe/Bucharest'), 'YYYY-MM-DD'),
  'the last is the current week, from Monday in Bucharest');
select is(pg_temp.week_total('created'), 8, 'one older than twelve weeks is not new');
select is(pg_temp.week_total('observed'), 7, 'one without seven days behind it is not judged yet');
select is(pg_temp.week_total('started'), 2, 'a first document after the seventh day, or by an admin acting as a member, does not count');

select is((select customers -> 'trials' from numbers), '{"ended":5,"converted":2,"paidLater":1}'::jsonb,
  'a trial paid early is judged with those who signed up with it, a payment weeks later is told apart, and who never had a trial is left out');

select is(pg_temp.feature('documents'), '{"usedBefore":1,"usedAgain":1,"usedRecently":3}'::jsonb, 'documents');
select is(pg_temp.feature('trainings'), '{"usedBefore":0,"usedAgain":0,"usedRecently":1}'::jsonb,
  'a training copied from paper, deleted since, or saved by an admin acting as a member is left out');
select is(pg_temp.feature('tests'), '{"usedBefore":1,"usedAgain":0,"usedRecently":0}'::jsonb, 'a test written up from paper is left out');
select is(pg_temp.feature('signatures'), '{"usedBefore":0,"usedAgain":0,"usedRecently":1}'::jsonb, 'a paper signature is left out');
select is(pg_temp.feature('imports'), '{"usedBefore":1,"usedAgain":1,"usedRecently":1}'::jsonb,
  'an import confirmed while an admin acted as the member is left out');
select is(pg_temp.feature('any'), '{"usedBefore":2,"usedAgain":1,"usedRecently":3}'::jsonb, 'any of them, each organization once');

select is((select customers -> 'signing' from numbers),
  '{"signed":2,"partlySigned":1,"nothingSigned":1,"wrongCode":1,"notEntered":2}'::jsonb,
  'one outcome per session; an open session and a tester''s are left out');

select ok(not has_function_privilege('anon', 'public.admin_business_numbers(boolean, timestamptz)', 'execute'), 'anon cannot ask');
select ok(not has_function_privilege('authenticated', 'public.admin_business_numbers(boolean, timestamptz)', 'execute'), 'nor can a member');
select ok(has_function_privilege('service_role', 'public.admin_business_numbers(boolean, timestamptz)', 'execute'), 'the API can');

select * from finish();
rollback;
