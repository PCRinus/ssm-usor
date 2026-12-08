begin;
select plan(24);

insert into public.organizations (id, name)
values ('d8894fca-10c7-453d-9f7f-4fa44350e0c3', 'ID Read Credits Test');

create function pg_temp.read_card(key text, credits int default 1, require_balance boolean default true)
returns table (charged int, refused boolean, balance int, gift_left int, extra_blocks int)
language sql as $$
  select * from public.charge_credits(
    'd8894fca-10c7-453d-9f7f-4fa44350e0c3', 'id_read', credits, null, null, null, key,
    require_balance, date_trunc('month', now()), date_trunc('month', now()) + interval '1 month',
    1, null, null, null
  );
$$;

set local role authenticated;
select throws_ok(
  $$ select public.refund_id_read_credits('id-read:test') $$,
  '42501', null, 'a participant cannot refund a read'
);

set local role service_role;
select results_eq(
  $$ select charged, refused, balance from pg_temp.read_card('id-read:test') $$,
  $$ values (1, false, 0) $$,
  'an ID read takes one credit from the organization'
);
select results_eq(
  $$ select charged, refused, balance from pg_temp.read_card('id-read:test') $$,
  $$ values (1, false, 0) $$,
  'retrying a charge with the same key consumes one credit in total'
);
select results_eq(
  $$ select charged, refused, balance from pg_temp.read_card('id-read:test-exhausted') $$,
  $$ values (0, true, 0) $$,
  'the next read is refused after the credit runs out'
);
select is(
  (select count(*) from public.credit_entries where key = 'id-read:test-exhausted'),
  0::bigint, 'a refused read has no ledger entry'
);
select throws_ok(
  $$ select * from pg_temp.read_card('id-read:test-two', 2) $$,
  '22023', 'not_a_charge', 'an ID read can only request one credit'
);
select throws_ok(
  $$ select * from pg_temp.read_card('id-read:test-unchecked', 1, false) $$,
  '22023', 'not_a_charge', 'an ID read must have a credit before it begins'
);
select is(public.refund_id_read_credits('id-read:test'), 1, 'a failed read gives its credit back');
select is(public.refund_id_read_credits('id-read:test'), 0, 'a charge is refunded once');
select results_eq(
  $$ select charged, refused, balance from pg_temp.read_card('id-read:test-restored') $$,
  $$ values (1, false, 0) $$,
  'the returned credit can be used on another read'
);

reset role;
insert into public.clients (id, organization_id, legal_name, cui, stage)
values ('d8894fca-10c7-453d-9f7f-4fa44350e0c4', 'd8894fca-10c7-453d-9f7f-4fa44350e0c3', 'ID Read Client', '1590082', 'client');
insert into public.employees (id, organization_id, client_id, first_name, last_name, job_title, hired_at)
values ('d8894fca-10c7-453d-9f7f-4fa44350e0c5', 'd8894fca-10c7-453d-9f7f-4fa44350e0c3',
  'd8894fca-10c7-453d-9f7f-4fa44350e0c4', 'Andrei', 'Mihăilescu', 'Curier', '2025-01-01');
insert into public.work_accident_cases (id, organization_id, client_id, start, kind, occurred_at,
  outside_company_name, outside_address, description, suggested_route)
select n, 'd8894fca-10c7-453d-9f7f-4fa44350e0c3',
  'd8894fca-10c7-453d-9f7f-4fa44350e0c4', 'event', 'accident', now(), 'Atelier Nord',
  'Strada Atelierului 10', 'S-a produs o cădere.', 'commission'
from (values ('d8894fca-10c7-453d-9f7f-4fa44350e0c6'::uuid),
  ('d8894fca-10c7-453d-9f7f-4fa44350e0c9'::uuid)) fixture(n);
insert into public.work_accident_statements (id, organization_id, client_id, case_id, employee_id, role)
select n, 'd8894fca-10c7-453d-9f7f-4fa44350e0c3', 'd8894fca-10c7-453d-9f7f-4fa44350e0c4',
  case_id, 'd8894fca-10c7-453d-9f7f-4fa44350e0c5', 'witness'
from (values
  ('d8894fca-10c7-453d-9f7f-4fa44350e0c7'::uuid, 'd8894fca-10c7-453d-9f7f-4fa44350e0c6'::uuid),
  ('d8894fca-10c7-453d-9f7f-4fa44350e0c8'::uuid, 'd8894fca-10c7-453d-9f7f-4fa44350e0c9'::uuid)
) fixture(n, case_id);
insert into public.usage_extras (organization_id, kind, ceiling_cents)
values ('d8894fca-10c7-453d-9f7f-4fa44350e0c3', 'credits', 50000);

create function pg_temp.read_statement(key text, allowance int default null,
  statement uuid default 'd8894fca-10c7-453d-9f7f-4fa44350e0c7') returns text language sql as $$
  select public.charge_statement_id_read('d8894fca-10c7-453d-9f7f-4fa44350e0c3', statement, key,
    date_trunc('month', now()), date_trunc('month', now()) + interval '1 month', allowance, null, null, null);
$$;

set local role authenticated;
select throws_ok($$ select pg_temp.read_statement('id-read:no-access') $$, '42501', null,
  'participants cannot charge credits directly');
set local role service_role;
select is(pg_temp.read_statement('id-read:out-of-credits', 1), 'insufficient_credits',
  'a statement read cannot buy credits even at a positive extra credit ceiling');
select is((select count(*) from public.credit_extra_blocks where organization_id = 'd8894fca-10c7-453d-9f7f-4fa44350e0c3'),
  0::bigint, 'an exhausted statement read buys no blocks');
select is((select count(*) from public.credit_entries where key = 'id-read:out-of-credits'),
  0::bigint, 'an exhausted statement read has no ledger entry');
select is(pg_temp.read_statement('id-read:cap-1'), 'charged', 'the first read is charged');
select is(pg_temp.read_statement('id-read:cap-1'), 'charged', 'the same charge key does not take another slot');
select is(pg_temp.read_statement('id-read:cap-' || n), 'charged', 'read ' || n || ' is within the cap')
from generate_series(2, 5) n;
select is(pg_temp.read_statement('id-read:capped'), 'limit_reached', 'a sixth read is refused');
select is(public.refund_id_read_credits('id-read:cap-3'), 1, 'a failed read refunds its charge');
select is(pg_temp.read_statement('id-read:replacement'), 'charged', 'a refund releases one slot');
select is(pg_temp.read_statement('id-read:other-statement', null, 'd8894fca-10c7-453d-9f7f-4fa44350e0c8'),
  'charged', 'another statement has its own cap');

select * from finish();
rollback;
