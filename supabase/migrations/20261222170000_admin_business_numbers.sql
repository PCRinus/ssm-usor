-- The log keeps a training's source too: once the training is deleted, nothing else tells one held
-- in the app from one copied from paper.
drop trigger audit_insert on public.trainings;
drop trigger audit_update on public.trainings;
drop trigger audit_delete on public.trainings;
create trigger audit_insert after insert on public.trainings
  referencing new table as new_rows
  for each statement execute function audit.record_changes('id', 'domain', 'phase', 'source');
create trigger audit_update after update on public.trainings
  referencing old table as old_rows new table as new_rows
  for each statement execute function audit.record_changes('id', 'domain', 'phase', 'source');
create trigger audit_delete after delete on public.trainings
  referencing old table as old_rows
  for each statement execute function audit.record_changes('id', 'domain', 'phase', 'source');

-- The admin area's Numbers page (ADR 056, "Measure outcomes from work the service already does"):
-- totals only, never an organization or a person. Work is read from the audit log where it can be,
-- since its events outlive a deleted client.
create function public.admin_business_numbers(
  p_include_tests boolean default false,
  p_now timestamptz default now()
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with every_organization as materialized (
    select
      o.id, o.created_at, s.organization_id is not null as has_subscription,
      s.plan, s.status, s.trial_ends_at, s.first_paid_at,
      -- Paying during the trial moves trial_ends_at to the payment (ADR 029). Judged by that date,
      -- payers would count as ended trials days before the others who signed up with them.
      case when s.trial_ends_at is not null
        then greatest(s.trial_ends_at, s.created_at + interval '14 days')
      end as planned_trial_end,
      -- Without a subscription row: seeded, end-to-end or older than billing (ADR 029).
      s.organization_id is null
        or s.tester_allowances
        -- A later extension can clear the flag; the record of the change stays.
        or exists (
          select 1 from public.subscription_changes c
          where c.organization_id = o.id and c.details ->> 'tester' = 'true'
        )
        or exists (
          select 1 from public.organization_members m
          join auth.users u on u.id = m.user_id
          where m.organization_id = o.id and u.raw_app_meta_data ->> 'role' = 'admin'
        ) as is_test
    from public.organizations o
    left join public.subscriptions s on s.organization_id = o.id
  ),
  counted as materialized (
    select * from every_organization where p_include_tests or not is_test
  ),
  -- An admin who is no member can only have been acting as one. The audit log marks most such acts
  -- itself, but not a background job's, and imports keep only who confirmed them.
  visiting_admins as materialized (
    select c.id as organization_id, u.id as user_id
    from auth.users u
    cross join counted c
    where u.raw_app_meta_data ->> 'role' = 'admin'
      and not exists (
        select 1 from public.organization_members m
        where m.organization_id = c.id and m.user_id = u.id
      )
  ),
  states as (
    select
      case
        when not has_subscription then 'none'
        when status = 'active' then 'paying'
        when status = 'past_due' then 'past_due'
        when status = 'canceled' then 'canceled'
        when trial_ends_at > p_now then 'trial'
        else 'trial_over'
      end as state,
      plan
    from counted
  ),
  weeks as (
    select w as week, w at time zone 'Europe/Bucharest' as starts_at,
      (w + interval '7 days') at time zone 'Europe/Bucharest' as ends_at
    from generate_series(
      date_trunc('week', p_now at time zone 'Europe/Bucharest') - interval '11 weeks',
      date_trunc('week', p_now at time zone 'Europe/Bucharest'),
      interval '7 days'
    ) as w
  ),
  new_organizations as (
    select c.created_at, c.created_at <= p_now - interval '7 days' as observed,
      exists (
        select 1 from audit.events e
        where e.organization_id = c.id
          and e.occurred_at >= c.created_at and e.occurred_at < c.created_at + interval '7 days'
          and e.action = 'insert' and e.table_name = 'document_revisions'
          and e.impersonating_user_id is null
          and not exists (
            select 1 from visiting_admins v
            where v.organization_id = e.organization_id and v.user_id = e.actor_id
          )
      ) as started
    from counted c
    where c.created_at >= (select min(starts_at) from weeks) and c.created_at <= p_now
  ),
  by_week as (
    select w.week, count(n.created_at) as created,
      count(*) filter (where n.observed) as observed,
      count(*) filter (where n.observed and n.started) as started
    from weeks w
    left join new_organizations n on n.created_at >= w.starts_at and n.created_at < w.ends_at
    group by w.week
  ),
  -- The account becomes read-only when the trial ends, which is when some owners decide: a payment
  -- in the seven days after it still counts as the trial's.
  trials as (
    select first_paid_at <= planned_trial_end + interval '7 days' as converted,
      first_paid_at > planned_trial_end + interval '7 days' as paid_later
    from counted
    where planned_trial_end <= p_now - interval '7 days'
      and planned_trial_end > p_now - interval '97 days'
  ),
  work as (
    select e.organization_id, e.occurred_at,
      case
        when e.table_name = 'document_revisions' then 'documents'
        when e.table_name = 'trainings' then 'trainings'
        when e.table_name = 'test_results' then 'tests'
        else 'signatures'
      end as feature
    from counted c
    join audit.events e on e.organization_id = c.id
      and e.occurred_at > p_now - interval '60 days' and e.occurred_at <= p_now
    where e.action = 'insert'
      and e.impersonating_user_id is null
      and not exists (
        select 1 from visiting_admins v
        where v.organization_id = e.organization_id and v.user_id = e.actor_id
      )
      and (
        e.table_name in (
          'document_revisions', 'agreement_signatures', 'itm_report_signatures',
          'work_accident_statement_signatures'
        )
        or (e.table_name in ('training_signatures', 'test_sheet_signatures')
          and e.details #>> '{method,1}' = 'electronic')
        or (e.table_name = 'test_results' and e.details #>> '{source,1}' = 'portal')
        or (e.table_name = 'trainings' and e.details #>> '{source,1}' = 'app')
      )
    union all
    select i.organization_id, i.confirmed_at, 'imports'
    from counted c
    join public.imports i on i.organization_id = c.id
    where i.confirmed_at > p_now - interval '60 days' and i.confirmed_at <= p_now
      and not exists (
        select 1 from visiting_admins v
        where v.organization_id = i.organization_id and v.user_id = i.confirmed_by
      )
  ),
  use_by_organization as (
    select f.feature, w.organization_id,
      bool_or(w.occurred_at <= p_now - interval '30 days') as before,
      bool_or(w.occurred_at > p_now - interval '30 days') as recently
    from work w
    cross join lateral (values (w.feature), ('any')) as f (feature)
    group by f.feature, w.organization_id
  ),
  repeat_use as (
    select f.feature, f.position,
      count(*) filter (where u.before) as used_before,
      count(*) filter (where u.before and u.recently) as used_again,
      count(*) filter (where u.recently) as used_recently
    from unnest(array['any', 'documents', 'trainings', 'tests', 'signatures', 'imports'])
      with ordinality as f (feature, position)
    left join use_by_organization u on u.feature = f.feature
    group by f.feature, f.position
  ),
  session_items as (
    select s.id as session_id, s.verified_at, s.attempts,
      coalesce(r.organization_id, a.organization_id, st.organization_id) as organization_id,
      case
        when i.request_id is not null then
          exists (select 1 from public.training_signatures x
            where x.signing_session_id = s.id and x.request_id = i.request_id)
          or exists (select 1 from public.test_sheet_signatures x
            where x.signing_session_id = s.id and x.request_id = i.request_id)
          or exists (select 1 from public.itm_report_signatures x
            where x.signing_session_id = s.id and x.request_id = i.request_id)
        when i.agreement_employee_id is not null then
          exists (select 1 from public.agreement_signatures x
            where x.signing_session_id = s.id and x.employee_id = i.agreement_employee_id)
        else
          exists (select 1 from public.work_accident_statement_signatures x
            where x.signing_session_id = s.id and x.statement_id = i.statement_id)
      end as signed
    from public.signing_sessions s
    join public.signing_session_items i on i.session_id = s.id
    left join public.signature_requests r on r.id = i.request_id
    left join public.employees a on a.id = i.agreement_employee_id
    left join public.work_accident_statements st on st.id = i.statement_id
    -- A session still open has no outcome yet.
    where s.created_at > p_now - interval '30 days' and s.expires_at <= p_now
  ),
  signing as (
    select
      case
        when verified_at is null and attempts >= 3 then 'wrong_code'
        when verified_at is null then 'not_entered'
        when bool_and(signed) then 'signed'
        when bool_or(signed) then 'partly_signed'
        else 'nothing_signed'
      end as outcome
    from session_items
    where organization_id in (select id from counted)
    group by session_id, verified_at, attempts
  )
  select jsonb_build_object(
    'tests', (select count(*) from every_organization where is_test),
    'organizations', (select jsonb_build_object(
      'trial', count(*) filter (where state = 'trial'),
      'paying', count(*) filter (where state = 'paying'),
      'pastDue', count(*) filter (where state = 'past_due'),
      'trialOver', count(*) filter (where state = 'trial_over'),
      'canceled', count(*) filter (where state = 'canceled'),
      'noSubscription', count(*) filter (where state = 'none')
    ) from states),
    'payingByPlan', (select jsonb_build_object(
      'start', count(*) filter (where plan = 'start'),
      'profesional', count(*) filter (where plan = 'profesional'),
      'enterprise', count(*) filter (where plan = 'enterprise')
    ) from states where state in ('paying', 'past_due')),
    'newByWeek', (select jsonb_agg(jsonb_build_object(
      'week', to_char(week, 'YYYY-MM-DD'), 'created', created, 'observed', observed, 'started', started
    ) order by week) from by_week),
    'trials', (select jsonb_build_object(
      'ended', count(*),
      'converted', count(*) filter (where converted),
      'paidLater', count(*) filter (where paid_later)
    ) from trials),
    'repeatUse', (select jsonb_agg(jsonb_build_object(
      'feature', feature, 'usedBefore', used_before, 'usedAgain', used_again, 'usedRecently', used_recently
    ) order by position) from repeat_use),
    'signing', (select jsonb_build_object(
      'signed', count(*) filter (where outcome = 'signed'),
      'partlySigned', count(*) filter (where outcome = 'partly_signed'),
      'nothingSigned', count(*) filter (where outcome = 'nothing_signed'),
      'wrongCode', count(*) filter (where outcome = 'wrong_code'),
      'notEntered', count(*) filter (where outcome = 'not_entered')
    ) from signing)
  );
$$;

comment on function public.admin_business_numbers(boolean, timestamptz) is
  'Totals for the admin area''s Numbers page (ADR 056): organizations by state, new ones by week and whether they made a document in their first seven days, trials that led to a payment, repeat use by feature and signing outcomes. Test organizations are left out unless asked for.';

revoke all on function public.admin_business_numbers(boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_business_numbers(boolean, timestamptz) to service_role;

notify pgrst, 'reload schema';
