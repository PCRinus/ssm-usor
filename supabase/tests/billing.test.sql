begin;
select plan(34);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'specialist@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('bbbbbbbb-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('cccccccc-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@test', 'x', now(), '{"provider":"email","role":"admin"}', '{}', now(), now());

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Paying Org'),
  ('22222222-0000-4000-8000-000000000001', 'Other Org');

insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'specialist'),
  ('bbbbbbbb-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'owner');

create or replace function pg_temp.act_as(user_id text, app_metadata jsonb default '{"provider":"email"}', aal text default 'aal1')
returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'aal', aal, 'app_metadata', app_metadata)::text, true);
$$;

set local role service_role;

insert into public.subscriptions (organization_id, plan, status, trial_ends_at, access_until)
values ('11111111-0000-4000-8000-000000000001', 'start', 'trialing', now() + interval '10 days', now() + interval '10 days');

select results_eq(
  $$ select employee_step is null, stripe_subscription_id is null, invoice_email is null
     from public.subscriptions where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  $$ values (true, true, true) $$,
  'a trial has no step and nothing in Stripe'
);

select throws_ok(
  $$ update public.subscriptions set stripe_subscription_id = 'sub_1Abc'
     where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  '23514', null,
  'a Stripe subscription needs its customer, interval and price version'
);

select throws_ok(
  $$ update public.subscriptions set stripe_customer_id = 'cus_1Abc'
     where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  '23514', null,
  'a Stripe customer needs the account it lives in'
);

select throws_ok(
  $$ update public.subscriptions
     set stripe_account = 'acct_1Pfa', stripe_customer_id = 'cus_1Abc',
         stripe_subscription_id = 'sub_1Abc', billing_interval = 'year', price_version = 'v2'
     where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  '23514', null,
  'a chosen plan needs its step'
);

select lives_ok(
  $$ update public.subscriptions
     set stripe_account = 'acct_1Pfa', stripe_customer_id = 'cus_1Abc',
         stripe_subscription_id = 'sub_1Abc', billing_interval = 'year', price_version = 'v2',
         employee_step = 500, invoice_email = 'contabilitate@firma.ro',
         current_period_end = now() + interval '1 year'
     where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  'a chosen plan records its Stripe ids, interval, price version and step'
);

select throws_ok(
  $$ insert into public.subscriptions (organization_id, plan, status, stripe_account, stripe_customer_id, stripe_subscription_id, billing_interval, price_version, employee_step)
     values ('22222222-0000-4000-8000-000000000001', 'start', 'active', 'acct_1Pfa', 'cus_2Abc', 'sub_1Abc', 'month', 'v2', 250) $$,
  '23505', null,
  'a Stripe subscription belongs to one organization'
);

select throws_ok(
  $$ update public.subscriptions set employee_step = 1000
     where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  '23514', null,
  'a step is one of its plan''s: Start stops at 750'
);

select lives_ok(
  $$ update public.subscriptions set plan = 'profesional', employee_step = 1000
     where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  'and Profesional has a step of 1,000'
);

select throws_ok(
  $$ update public.subscriptions set invoice_email = 'not an email'
     where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  '23514', null,
  'the email for invoices is an email'
);

select throws_ok(
  $$ update public.subscriptions set price_version = '1'
     where organization_id = '11111111-0000-4000-8000-000000000001' $$,
  '23514', null,
  'a price version reads like v1'
);

insert into public.billing_invoices (stripe_invoice_id, organization_id, stripe_account, kind, amount_cents, currency, issued_at, oblio_series, oblio_number, oblio_link)
values
  ('in_1Paid', '11111111-0000-4000-8000-000000000001', 'acct_1Pfa', 'invoice', 47190, 'eur', now(), 'SSMUSOR', '0001', 'https://www.oblio.eu/docs/preview/invoice/1'),
  ('in_1Other', '22222222-0000-4000-8000-000000000001', 'acct_1Pfa', 'proforma', 4719, 'eur', now(), 'TEST', '0001', 'https://www.oblio.eu/docs/preview/proforma/1');

select lives_ok(
  $$ insert into public.billing_invoices (stripe_invoice_id, organization_id, stripe_account, kind, amount_cents, currency)
     values ('in_1Pending', '11111111-0000-4000-8000-000000000001', 'acct_1Pfa', 'invoice', 4719, 'eur') $$,
  'a paid invoice is recorded before Oblio issues it'
);

select throws_ok(
  $$ insert into public.billing_invoices (stripe_invoice_id, organization_id, stripe_account, kind, amount_cents, currency, issued_at)
     values ('in_1Half', '11111111-0000-4000-8000-000000000001', 'acct_1Pfa', 'invoice', 4719, 'eur', now()) $$,
  '23514', null,
  'an issued invoice carries its Oblio series, number and link'
);

select lives_ok(
  $$ insert into public.billing_invoices (stripe_invoice_id, organization_id, stripe_account, kind, amount_cents, currency, storno_of)
     values ('re_1Refund', '11111111-0000-4000-8000-000000000001', 'acct_1Pfa', 'invoice', -47190, 'eur', 'in_1Paid') $$,
  'a refund is recorded as a storno of the invoice it reverses'
);

select throws_ok(
  $$ insert into public.billing_invoices (stripe_invoice_id, organization_id, stripe_account, kind, amount_cents, currency, storno_of)
     values ('re_2Refund', '11111111-0000-4000-8000-000000000001', 'acct_1Pfa', 'invoice', 47190, 'eur', 'in_1Paid') $$,
  '23514', null,
  'a storno takes the amount back'
);

select throws_ok(
  $$ insert into public.billing_invoices (stripe_invoice_id, organization_id, stripe_account, kind, amount_cents, currency)
     values ('in_1Minus', '11111111-0000-4000-8000-000000000001', 'acct_1Pfa', 'invoice', -100, 'eur') $$,
  '23514', null,
  'an invoice is never negative'
);

select lives_ok(
  $$ insert into public.stripe_events (id, type) values ('evt_1First', 'invoice.paid') $$,
  'the service role records a webhook event'
);

select throws_ok(
  $$ insert into public.stripe_events (id, type) values ('evt_1First', 'invoice.paid') $$,
  '23505', null,
  'and the same event cannot be recorded twice'
);

reset role;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select results_eq(
  $$ select stripe_invoice_id from public.billing_invoices order by stripe_invoice_id $$,
  $$ values ('in_1Paid'), ('in_1Pending'), ('re_1Refund') $$,
  'the owner reads its own organization''s invoices and no other'
);

reset role;
insert into public.impersonations (admin_user_id, target_user_id, reason)
values ('cccccccc-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', 'support');
select pg_temp.act_as('cccccccc-0000-4000-8000-000000000003', '{"provider":"email","role":"admin"}', 'aal2');

select is_empty(
  $$ select 1 from public.billing_invoices $$,
  'an admin impersonating the owner reads no invoices: only the owner in person does'
);

reset role;
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000002');

select is_empty(
  $$ select 1 from public.billing_invoices $$,
  'a specialist reads no invoices: they are the owner''s'
);

select results_eq(
  $$ select plan::text, billing_interval::text, employee_step from public.subscriptions $$,
  $$ values ('profesional', 'year', 1000) $$,
  'a member reads its subscription''s plan, interval and step'
);

select throws_ok(
  $$ select invoice_email from public.subscriptions $$,
  '42501', null,
  'a member does not read where invoices go: that is the owner''s'
);

select throws_ok(
  $$ select stripe_customer_id from public.subscriptions $$,
  '42501', null,
  'nor the Stripe customer'
);

select throws_ok(
  $$ update public.subscriptions set invoice_email = 'eu@firma.ro' $$,
  '42501', null,
  'a member cannot change where invoices go through the data API'
);

select throws_ok(
  $$ insert into public.billing_invoices (stripe_invoice_id, organization_id, stripe_account, kind, amount_cents, currency)
     values ('in_1Forged', '11111111-0000-4000-8000-000000000001', 'acct_1Pfa', 'invoice', 0, 'eur') $$,
  '42501', null,
  'a member cannot record an invoice'
);

select throws_ok(
  $$ update public.billing_invoices set amount_cents = 0 $$,
  '42501', null,
  'a member cannot change an invoice'
);

select throws_ok(
  $$ delete from public.billing_invoices $$,
  '42501', null,
  'a member cannot delete an invoice'
);

select throws_ok(
  $$ select * from public.stripe_events $$,
  '42501', null,
  'a member cannot read the webhook events'
);

reset role;
set local role anon;

select throws_ok(
  $$ select * from public.billing_invoices $$,
  '42501', null,
  'an anonymous caller cannot read invoices'
);

select throws_ok(
  $$ select * from public.stripe_events $$,
  '42501', null,
  'an anonymous caller cannot read the webhook events'
);

reset role;

select is(
  (select public from storage.buckets where id = 'billing-invoices'),
  false,
  'the invoices bucket is private'
);

select results_eq(
  $$ select count(*)::int from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and (qual like '%billing-invoices%' or with_check like '%billing-invoices%') $$,
  array[0],
  'no storage policy opens the invoices bucket to members'
);

insert into public.subscription_changes (organization_id, source, change, details)
values ('11111111-0000-4000-8000-000000000001', 'stripe', 'operator_alerted',
  '{"alert": "payment_failed", "alert_key": "payment_failed:in_1Test"}');

select throws_ok(
  $$ insert into public.subscription_changes (organization_id, source, change, details)
     values ('11111111-0000-4000-8000-000000000001', 'stripe', 'operator_alerted',
       '{"alert": "payment_failed", "alert_key": "payment_failed:in_1Test"}') $$,
  '23505', null,
  'an alert to the operator is claimed once'
);

insert into public.subscription_changes (organization_id, source, change, details)
values ('11111111-0000-4000-8000-000000000001', 'stripe', 'customer_notified',
  '{"notice": "payment_failed", "notice_key": "payment_failed:in_1Test"}');

select throws_ok(
  $$ insert into public.subscription_changes (organization_id, source, change, details)
     values ('11111111-0000-4000-8000-000000000001', 'stripe', 'customer_notified',
       '{"notice": "payment_failed", "notice_key": "payment_failed:in_1Test"}') $$,
  '23505', null,
  'a billing payment email to the customer is claimed once'
);

select * from finish();
rollback;
