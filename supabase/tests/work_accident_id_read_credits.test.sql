begin;
select plan(10);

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

select * from finish();
rollback;
