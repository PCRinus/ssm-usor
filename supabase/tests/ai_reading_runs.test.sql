begin;
select plan(13);

insert into public.organizations (id, name)
values ('8a4c2d10-1b3e-4f5a-9c7d-2e4f6a8b0c12', 'AI Reading Telemetry Test');

set local role authenticated;
select throws_ok(
  $$ select * from public.ai_reading_runs $$,
  '42501', null, 'authenticated users cannot read ai_reading_runs'
);
select throws_ok(
  $$ select * from public.record_ai_reading_run('statement_id', 'succeeded') $$,
  '42501', null, 'authenticated users cannot call record_ai_reading_run'
);

set local role anon;
select throws_ok(
  $$ select * from public.ai_reading_runs $$,
  '42501', null, 'anon cannot read ai_reading_runs'
);

set local role service_role;

select results_eq(
  $$
    select fallback_alert_claimed
    from public.record_ai_reading_run(
      'statement_id',
      'succeeded',
      '8a4c2d10-1b3e-4f5a-9c7d-2e4f6a8b0c12',
      'id-read:11111111-1111-4111-8111-111111111111',
      null,
      null,
      'gemini-3.1-flash-lite',
      null,
      null,
      0.0012,
      false
    )
  $$,
  $$ values (false) $$,
  'a normal reading records without claiming a fallback alert'
);

select results_eq(
  $$
    select fallback_alert_claimed
    from public.record_ai_reading_run(
      'statement_id',
      'succeeded',
      '8a4c2d10-1b3e-4f5a-9c7d-2e4f6a8b0c12',
      'id-read:22222222-2222-4222-8222-222222222222',
      null,
      null,
      'gpt-6.1-terra',
      'gemini-3.1-flash-lite',
      'http_429',
      0.0045,
      true,
      date '2026-12-11'
    )
  $$,
  $$ values (true) $$,
  'the first fallback for a kind and reason on a UTC day claims the alert slot'
);

select results_eq(
  $$
    select fallback_alert_claimed
    from public.record_ai_reading_run(
      'statement_id',
      'succeeded',
      '8a4c2d10-1b3e-4f5a-9c7d-2e4f6a8b0c12',
      'id-read:33333333-3333-4333-8333-333333333333',
      null,
      null,
      'gpt-6.1-terra',
      'gemini-3.1-flash-lite',
      'http_429',
      0.0045,
      true,
      date '2026-12-11'
    )
  $$,
  $$ values (false) $$,
  'a second fallback for the same kind and reason on the same UTC day still records the run without claiming again'
);

select results_eq(
  $$
    select fallback_alert_claimed
    from public.record_ai_reading_run(
      'statement_id',
      'succeeded',
      '8a4c2d10-1b3e-4f5a-9c7d-2e4f6a8b0c12',
      'id-read:44444444-4444-4444-8444-444444444444',
      null,
      null,
      'gpt-6.1-terra',
      'gemini-3.1-flash-lite',
      'timeout',
      0.0045,
      true,
      date '2026-12-11'
    )
  $$,
  $$ values (true) $$,
  'a different fallback reason on the same day claims its own alert slot'
);

select results_eq(
  $$
    select fallback_alert_claimed
    from public.record_ai_reading_run(
      'statement_id',
      'succeeded',
      '8a4c2d10-1b3e-4f5a-9c7d-2e4f6a8b0c12',
      'id-read:55555555-5555-4555-8555-555555555555',
      null,
      null,
      'gpt-6.1-terra',
      'gemini-3.1-flash-lite',
      'http_429',
      0.0045,
      true,
      date '2026-12-12'
    )
  $$,
  $$ values (true) $$,
  'the next UTC day claims a fresh alert slot for the same reason'
);

select is(
  (select count(*) from public.ai_reading_runs where organization_id = '8a4c2d10-1b3e-4f5a-9c7d-2e4f6a8b0c12'),
  5::bigint,
  'all five recorded runs are stored for the daily summary'
);

update public.ai_reading_runs
set fallback_alerted_day = null
where reading_key = 'id-read:22222222-2222-4222-8222-222222222222';

select results_eq(
  $$
    select fallback_alert_claimed
    from public.record_ai_reading_run(
      'statement_id',
      'succeeded',
      '8a4c2d10-1b3e-4f5a-9c7d-2e4f6a8b0c12',
      'id-read:66666666-6666-4666-8666-666666666666',
      null,
      null,
      'gpt-6.1-terra',
      'gemini-3.1-flash-lite',
      'http_429',
      0.0045,
      true,
      date '2026-12-11'
    )
  $$,
  $$ values (true) $$,
  'releasing a failed Discord claim lets a subsequent fallback on the same day claim the slot'
);

select throws_ok(
  $$
    select * from public.record_ai_reading_run(
      'statement_id',
      'failed',
      null,
      null,
      'Popescu Ion free text reason'
    )
  $$,
  '23514', null, 'free-text reason values are rejected by the database check constraint'
);

select throws_ok(
  $$
    select * from public.record_ai_reading_run(
      'statement_id',
      'succeeded',
      null,
      null,
      null,
      null,
      'gpt-6.1-terra',
      'gemini-3.1-flash-lite',
      null
    )
  $$,
  '23514', null, 'fallback_from requires fallback_reason'
);

reset role;
delete from public.organizations where id = '8a4c2d10-1b3e-4f5a-9c7d-2e4f6a8b0c12';
select is(
  (select count(*) from public.ai_reading_runs where reading_key = 'id-read:11111111-1111-4111-8111-111111111111' and organization_id is null),
  1::bigint,
  'deleting an organization nulls organization_id without blocking deletion'
);

select * from finish();
rollback;
