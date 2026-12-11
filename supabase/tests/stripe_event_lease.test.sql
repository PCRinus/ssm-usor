begin;
select plan(26);

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Billing Org One'),
  ('22222222-0000-4000-8000-000000000001', 'Billing Org Two');

set local role service_role;

select is(
  public.claim_stripe_event('evt_1Lease', 'invoice.payment_action_required'),
  'new',
  'first claim on an event returns new'
);

select results_eq(
  $$ select attempted_at is not null, attempts, processed_at is null, alerted_at is null, error is null
     from public.stripe_events where id = 'evt_1Lease' $$,
  $$ values (true, 1, true, true, true) $$,
  'first claim sets attempted_at and attempts = 1 with alerted_at null'
);

select is(
  public.claim_stripe_event('evt_1Lease', 'invoice.payment_action_required'),
  'in_progress',
  'a second claim while the lease is active returns in_progress'
);

select is(
  (select attempts from public.stripe_events where id = 'evt_1Lease'),
  1,
  'an in_progress claim does not increment attempts'
);

update public.stripe_events
set attempted_at = null, error = 'transient failure'
where id = 'evt_1Lease';

select is(
  public.claim_stripe_event('evt_1Lease', 'invoice.payment_action_required'),
  'retry',
  'a claim after a failure cleared attempted_at returns retry'
);

select results_eq(
  $$ select attempted_at is not null, attempts, error is null
     from public.stripe_events where id = 'evt_1Lease' $$,
  $$ values (true, 2, true) $$,
  'reclaiming after failure sets attempted_at, increments attempts and clears error'
);

update public.stripe_events
set attempted_at = now() - interval '100 seconds'
where id = 'evt_1Lease';

select is(
  public.claim_stripe_event('evt_1Lease', 'invoice.payment_action_required'),
  'in_progress',
  'a lease still within its window remains in_progress'
);

update public.stripe_events
set attempted_at = now() - interval '301 seconds',
    alerted_at = '2026-12-11T10:00:00Z'::timestamptz
where id = 'evt_1Lease';

select is(
  public.claim_stripe_event('evt_1Lease', 'invoice.payment_action_required'),
  'retry',
  'a claim after the lease expires returns retry'
);

select results_eq(
  $$ select attempted_at >= now() - interval '1 second', attempts
     from public.stripe_events where id = 'evt_1Lease' $$,
  $$ values (true, 3) $$,
  'reclaiming an expired lease refreshes attempted_at and increments attempts'
);

select is(
  (select alerted_at from public.stripe_events where id = 'evt_1Lease'),
  '2026-12-11T10:00:00Z'::timestamptz,
  'reclaiming a previously alerted event preserves alerted_at'
);

select ok(
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'stripe_events'
      and column_name = 'alerted_at'
      and data_type = 'timestamp with time zone'
  ),
  'stripe_events has a timestamptz alerted_at column'
);

select ok(
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'stripe_events'
      and column_name = 'given_up_at'
      and data_type = 'timestamp with time zone'
  ),
  'stripe_events has a timestamptz given_up_at column'
);

insert into public.stripe_events (id, type, attempted_at, attempts, given_up_at)
values ('evt_1GivenUp', 'invoice.paid', null, 2, now());

select is(
  public.claim_stripe_event('evt_1GivenUp', 'invoice.paid'),
  'done',
  'an event with given_up_at returns done so neither cron nor webhook redelivery runs it again'
);

select is(
  (select attempts from public.stripe_events where id = 'evt_1GivenUp'),
  2,
  'claiming a given-up event does not increment attempts'
);

update public.stripe_events
set processed_at = now(), attempted_at = null
where id = 'evt_1Lease';

select is(
  public.claim_stripe_event('evt_1Lease', 'invoice.payment_action_required'),
  'done',
  'a processed event returns done even if attempted_at is null'
);

select throws_ok(
  $$ select public.claim_stripe_event('evt_1BadLease', 'invoice.paid', -1) $$,
  '22023', null,
  'a negative lease duration is refused'
);

select throws_ok(
  $$ select public.claim_stripe_event('evt_1ZeroLease', 'invoice.paid', 0) $$,
  '22023', null,
  'a zero lease duration is refused'
);

select lives_ok(
  $$ insert into public.subscription_changes (organization_id, source, change, details)
     values (
       '11111111-0000-4000-8000-000000000001',
       'stripe',
       'payment_action_required',
       '{"stripe_event": "evt_1Hist", "stripe_invoice": "in_1"}'
     ) $$,
  'a Stripe event history row is inserted once'
);

select throws_ok(
  $$ insert into public.subscription_changes (organization_id, source, change, details)
     values (
       '11111111-0000-4000-8000-000000000001',
       'stripe',
       'payment_action_required',
       '{"stripe_event": "evt_1Hist", "stripe_invoice": "in_1"}'
     ) $$,
  '23505', null,
  'the same Stripe event and change cannot be recorded twice for the same organization'
);

select lives_ok(
  $$ insert into public.subscription_changes (organization_id, source, change, details)
     values (
       '11111111-0000-4000-8000-000000000001',
       'stripe',
       'customer.subscription.updated',
       '{"stripe_event": "evt_1Hist"}'
     ) $$,
  'the same Stripe event can record a different change kind'
);

select lives_ok(
  $$ insert into public.subscription_changes (organization_id, source, change, details)
     values (
       '11111111-0000-4000-8000-000000000001',
       'stripe',
       'payment_action_required',
       '{"stripe_event": "evt_2Hist", "stripe_invoice": "in_1"}'
     ) $$,
  'two distinct Stripe events recording the same change stay as separate history rows'
);

select lives_ok(
  $$ insert into public.subscription_changes (organization_id, source, change, details)
     values (
       '22222222-0000-4000-8000-000000000001',
       'stripe',
       'payment_action_required',
       '{"stripe_event": "evt_1Hist", "stripe_invoice": "in_1"}'
     ) $$,
  'another organization can record the same change and event id'
);

select lives_ok(
  $$ insert into public.subscription_changes (organization_id, source, change, details)
     values
       ('11111111-0000-4000-8000-000000000001', 'stripe', 'card_payment_declined',
         '{"stripe_event": "evt_1MultiInv", "stripe_invoice": "in_1"}'),
       ('11111111-0000-4000-8000-000000000001', 'stripe', 'card_payment_declined',
         '{"stripe_event": "evt_1MultiInv", "stripe_invoice": "in_2"}') $$,
  'one Stripe event can record the same change for distinct invoices'
);

select lives_ok(
  $$ insert into public.subscription_changes (organization_id, source, change, details)
     values
       ('11111111-0000-4000-8000-000000000001', 'stripe', 'operator_alerted',
         '{"alert": "payment_failed", "alert_key": "payment_failed:in_1A"}'),
       ('11111111-0000-4000-8000-000000000001', 'stripe', 'operator_alerted',
         '{"alert": "payment_failed", "alert_key": "payment_failed:in_1B"}') $$,
  'operator_alerted rows without stripe_event do not collide with the Stripe event unique index'
);

reset role;
set local role authenticated;

select throws_ok(
  $$ select public.claim_stripe_event('evt_1Auth', 'invoice.paid') $$,
  '42501', null,
  'authenticated cannot execute claim_stripe_event'
);

reset role;
set local role anon;

select throws_ok(
  $$ select public.claim_stripe_event('evt_1Anon', 'invoice.paid') $$,
  '42501', null,
  'anon cannot execute claim_stripe_event'
);

select * from finish();
rollback;
