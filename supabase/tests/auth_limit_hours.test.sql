begin;
select plan(9);

set local role authenticated;
select throws_ok(
  $$ select * from public.auth_limit_hours $$,
  '42501', null, 'authenticated users cannot read auth_limit_hours'
);
select throws_ok(
  $$ select * from public.record_auth_limit_event('email_sent', 1) $$,
  '42501', null, 'authenticated users cannot call record_auth_limit_event'
);

set local role anon;
select throws_ok(
  $$ select * from public.record_auth_limit_event('refused_email', 1) $$,
  '42501', null, 'anon cannot call record_auth_limit_event'
);
select throws_ok(
  $$ select public.release_auth_limit_alert('refused_email', date_trunc('hour', now())) $$,
  '42501', null, 'anon cannot call release_auth_limit_alert'
);

set local role service_role;

select results_eq(
  $$ select events, alert_claimed from public.record_auth_limit_event('email_sent', 2) $$,
  $$ values (1, false) $$,
  'an event below the threshold claims nothing'
);
select results_eq(
  $$ select events, alert_claimed from public.record_auth_limit_event('email_sent', 2) $$,
  $$ values (2, true) $$,
  'the event that reaches the threshold claims the hour''s alert'
);
select results_eq(
  $$ select events, alert_claimed from public.record_auth_limit_event('email_sent', 2) $$,
  $$ values (3, false) $$,
  'a later event in the same hour does not claim it again'
);

select public.release_auth_limit_alert('email_sent', date_trunc('hour', now()));
select results_eq(
  $$ select events, alert_claimed from public.record_auth_limit_event('email_sent', 2) $$,
  $$ values (4, true) $$,
  'a released claim is taken by the next event'
);
select results_eq(
  $$ select events, alert_claimed from public.record_auth_limit_event('sms_sent', 2) $$,
  $$ values (1, false) $$,
  'each kind counts on its own'
);

select * from finish();
rollback;
