-- The evaluation report 7.2 is made per half-year, for every client (ADR 020, amended
-- 2026-12-06): Legea 307/2006 art. 27 alin. (1) lit. j), as amended by OUG 17/2026, has the
-- technician present it to the administrator „semestrial sau ori de câte ori situația impune”,
-- whatever the headcount.

-- A period is the year followed by its half, 20261 for January to June, 20262 for July to
-- December: still a smallint, and still sorting as the periods do, so the views that take a
-- dated type's newest period by max() keep working unchanged. Must match
-- `documentPeriodSchema` in the contracts.
alter table public.client_documents drop constraint client_documents_period_range;

-- A report made for a whole year becomes its second half's: from ten employees that report
-- also serves as the annual one, and its file is kept as it was written.
update public.client_documents
set period = period * 10 + 2
where period between 2000 and 2100;

update public.client_documents
set title = 'Raportul de evaluare a capacității de apărare împotriva incendiilor'
where type_key = 'fire_annual_report'
  and title = 'Raportul anual de evaluare a capacității de apărare împotriva incendiilor';

alter table public.client_documents
  add constraint client_documents_period_range
    check (period between 20001 and 21002 and period % 10 in (1, 2));

comment on column public.client_documents.period is
  'The half-year a dated document reports on (ADR 020), its year followed by its half: 20261 for January to June 2026, 20262 for July to December; null for every other type, which appears once per client.';

-- Must match documentApplies.
-- No search_path setting: a function with one is never inlined, and the list reads this per client.
create or replace function public.built_in_document_types()
returns table (document_group public.document_group, type_key text, applies_when text)
language sql
immutable
parallel safe
as $$
  values
    ('documentation_set'::public.document_group, 'cover_decisions', 'always'),
    ('documentation_set', 'decision_training', 'always'),
    ('documentation_set', 'decision_risk_evaluation_team', 'always'),
    ('documentation_set', 'decision_first_aid', 'always'),
    ('documentation_set', 'decision_imminent_danger', 'always'),
    ('documentation_set', 'decision_workers_representative', 'from_ten_employees'),
    ('documentation_set', 'cover_general_training_material', 'always'),
    ('documentation_set', 'general_training_material', 'always'),
    ('documentation_set', 'cover_own_instructions', 'always'),
    ('documentation_set', 'own_instructions', 'always'),
    ('documentation_set', 'cover_training_themes', 'always'),
    ('documentation_set', 'training_themes', 'always'),
    ('documentation_set', 'cover_tests', 'always'),
    ('documentation_set', 'test_hiring', 'always'),
    ('documentation_set', 'protective_equipment_list', 'always'),
    ('documentation_set', 'cover_event_registers', 'always'),
    ('documentation_set', 'event_registers', 'always'),
    ('documentation_set', 'control_report', 'always'),
    ('documentation_set', 'risk_assessment', 'always'),
    ('documentation_set', 'risk_zones_record', 'always'),
    ('documentation_set', 'prevention_plan', 'always'),
    ('documentation_set', 'cover_employer_briefing', 'always'),
    ('documentation_set', 'employer_briefing', 'always'),
    ('documentation_set', 'control_regulation', 'always'),
    ('documentation_set', 'ssm_duties', 'always'),
    ('documentation_set', 'signing_regulation_annex', 'with_participants'),
    ('fire_safety_set', 'fire_cover_decisions', 'always'),
    ('fire_safety_set', 'fire_decision_organization', 'always'),
    ('fire_safety_set', 'fire_decision_training', 'always'),
    ('fire_safety_set', 'fire_decision_open_fire', 'always'),
    ('fire_safety_set', 'fire_decision_smoking', 'always'),
    ('fire_safety_set', 'fire_decision_technician', 'always'),
    ('fire_safety_set', 'fire_decision_instructions', 'always'),
    ('fire_safety_set', 'fire_decision_waste', 'always'),
    ('fire_safety_set', 'fire_decision_seasons', 'from_ten_employees'),
    ('fire_safety_set', 'fire_decision_control', 'from_ten_employees'),
    ('fire_safety_set', 'fire_cover_own_instructions', 'always'),
    ('fire_safety_set', 'fire_own_instructions', 'always'),
    ('fire_safety_set', 'fire_cover_training_themes', 'always'),
    ('fire_safety_set', 'fire_training_themes', 'always'),
    ('fire_safety_set', 'fire_training_schedule', 'always'),
    ('fire_safety_set', 'fire_cover_tests', 'always'),
    ('fire_safety_set', 'fire_test_hiring', 'always'),
    ('fire_safety_set', 'fire_test_annual', 'always'),
    ('fire_safety_set', 'fire_means_list', 'always'),
    ('fire_safety_set', 'fire_workplace_organization', 'always'),
    ('fire_safety_set', 'fire_substances_list', 'always'),
    ('fire_safety_set', 'fire_maintenance_schedules', 'always'),
    ('fire_safety_set', 'fire_cover_registers', 'always'),
    ('fire_safety_set', 'fire_registers', 'always'),
    ('fire_safety_set', 'fire_work_permit', 'always'),
    ('fire_safety_set', 'fire_installation_register', 'from_ten_employees_or_installations'),
    ('fire_safety_set', 'fire_extinguisher_register', 'always'),
    ('fire_safety_set', 'fire_drills', 'always'),
    ('fire_safety_set', 'fire_control_report', 'always'),
    ('fire_safety_set', 'fire_outside_staff_training', 'always'),
    ('fire_safety_set', 'fire_site_sheet', 'from_ten_employees'),
    ('fire_safety_set', 'fire_annual_report', 'always')
$$;

-- The clients list counts a dated type as present, once, when made for the latest half-year that
-- has ended or a later one: the report on a half is written after it ends. Must match `buildPack`.
create or replace view public.client_list
with (security_invoker = true)
as
select
  c.id,
  c.legal_name,
  c.cui,
  c.vat_payer,
  c.caen_code,
  c.trade_register_number,
  c.county_code,
  c.locality,
  c.address_line,
  c.legal_representative_name,
  c.declared_employee_count,
  c.stage,
  c.contact_name,
  c.contact_email,
  c.contact_phone,
  c.promoted_at,
  c.created_at,
  c.updated_at,
  c.archived_at,
  coalesce(c.promoted_at, c.created_at) as client_since,
  coalesce(e.employee_count, 0) as current_employee_count,
  coalesce(d.generated_type_keys, '{}') as documentation_generated_type_keys,
  coalesce(d.issued_count, 0) as documentation_issued_count,
  g.last_generated_at as documentation_last_generated_at,
  coalesce(d.fire_safety_generated_type_keys, '{}') as fire_safety_generated_type_keys,
  coalesce(d.fire_safety_issued_count, 0) as fire_safety_issued_count,
  g.fire_safety_last_generated_at,
  lower(public.unaccent_immutable(c.legal_name || ' ' || c.cui || ' ' || coalesce(c.locality, '')))
    as search_text,
  cardinality(coalesce(d.generated_type_keys, '{}')) + missing.documentation as documentation_total_count,
  case
    when cardinality(coalesce(d.generated_type_keys, '{}')) = 0 then 'none'
    when coalesce(d.issued_count, 0) >= cardinality(d.generated_type_keys) + missing.documentation
      then 'issued'
    else 'in_progress'
  end::public.documentation_state as documentation_state,
  cardinality(coalesce(d.fire_safety_generated_type_keys, '{}')) + missing.fire_safety
    as fire_safety_total_count,
  case
    when cardinality(coalesce(d.fire_safety_generated_type_keys, '{}')) = 0 then 'none'
    when coalesce(d.fire_safety_issued_count, 0)
      >= cardinality(d.fire_safety_generated_type_keys) + missing.fire_safety then 'issued'
    else 'in_progress'
  end::public.documentation_state as fire_safety_state,
  coalesce(t.employees, 0) as training_employee_count,
  coalesce(t.untrained, 0) as training_untrained_count,
  coalesce(t.overdue, 0) as training_overdue_count,
  coalesce(t.due, 0) as training_due_count,
  coalesce(t.attention, 0) as training_attention_count,
  case
    when t.attention > 0 then 0
    when t.due > 0 then 1
    when t.employees > 0 then 2
    else 3
  end as training_rank,
  case when t.attention > 0 then t.attention when t.due > 0 then t.due else 0 end
    as training_flagged_count,
  t.next_due_on as next_training_due_on,
  coalesce(t.tests_pending, 0) as tests_pending_count,
  behind.client_id is not null as documents_behind,
  gaps.client_id is not null as missing_basic_data,
  coalesce(signatures.pending, 0) as signatures_pending_count,
  coalesce(
    not sc.renews_automatically
      and (sc.start_date + make_interval(months => sc.duration_months))::date - 1
        between (now() at time zone 'Europe/Bucharest')::date
        and (now() at time zone 'Europe/Bucharest')::date + 60,
    false
  ) as contract_ending_within_60_days
from public.clients c
left join (
  select client_id, count(*)::integer as employee_count
  from public.employees
  where status = 'active' and archived_at is null
  group by client_id
) e on e.client_id = c.id
-- A document without a revision is what a failed generation leaves behind, not a document.
left join (
  select
    cd.client_id,
    array_agg(cd.type_key order by cd.type_key)
      filter (where cd.document_group = 'documentation_set') as generated_type_keys,
    (count(*) filter (where cd.document_group = 'documentation_set' and r.any_issued))::integer
      as issued_count,
    array_agg(cd.type_key order by cd.type_key)
      filter (where cd.document_group = 'fire_safety_set') as fire_safety_generated_type_keys,
    (count(*) filter (where cd.document_group = 'fire_safety_set' and r.any_issued))::integer
      as fire_safety_issued_count
  from public.client_documents cd
  join (
    select document_id, bool_or(status = 'issued') as any_issued
    from public.document_revisions
    group by document_id
  ) r on r.document_id = cd.id
  where cd.document_group in ('documentation_set', 'fire_safety_set')
    and (cd.period is null
      or cd.period >= (
        case when extract(month from now() at time zone 'Europe/Bucharest') <= 6
          then (extract(year from now() at time zone 'Europe/Bucharest')::integer - 1) * 10 + 2
          else extract(year from now() at time zone 'Europe/Bucharest')::integer * 10 + 1
        end
      )::smallint
      and not exists (
        select
        from public.client_documents newer
        join public.document_revisions nr on nr.document_id = newer.id
        where newer.client_id = cd.client_id
          and newer.type_key = cd.type_key
          and newer.period > cd.period
      ))
  group by cd.client_id
) d on d.client_id = c.id
left join (
  select
    client_id,
    max(created_at) filter (where document_group = 'documentation_set') as last_generated_at,
    max(created_at) filter (where document_group = 'fire_safety_set')
      as fire_safety_last_generated_at
  from public.document_generations
  group by client_id
) g on g.client_id = c.id
-- The signing annex applies as soon as one is invited, before the invitation is accepted.
left join (
  select client_id from public.client_participants where revoked_at is null
  union
  select client_id
  from public.participant_invitations
  where accepted_at is null and revoked_at is null and expires_at > now()
) p on p.client_id = c.id
-- The installation register follows the installations the register prints: those on a workplace
-- listed in the set, unarchived and with activity.
left join (
  select i.client_id
  from public.fire_installations i
  join public.client_workplaces w on w.id = i.workplace_id
  where w.archived_at is null
    and w.office_has_activity
    and i.kind in (
      'detection_alarm', 'interior_hydrants', 'exterior_hydrants', 'sprinklers', 'smoke_exhaust',
      'gas_detection'
    )
  group by i.client_id
) installations on installations.client_id = c.id
-- A generated document counts even where it no longer applies, as the set's tab still lists it.
left join lateral (
  select
    (count(*) filter (where b.document_group = 'documentation_set'))::integer as documentation,
    (count(*) filter (where b.document_group = 'fire_safety_set'))::integer as fire_safety
  from public.built_in_document_types() b
  where case b.applies_when
      when 'from_ten_employees' then coalesce(e.employee_count, 0) >= 10
      when 'from_ten_employees_or_installations'
        then coalesce(e.employee_count, 0) >= 10 or installations.client_id is not null
      when 'with_participants' then p.client_id is not null
      else true
    end
    and not b.type_key = any (
      case b.document_group
        when 'documentation_set' then coalesce(d.generated_type_keys, '{}')
        else coalesce(d.fire_safety_generated_type_keys, '{}')
      end
    )
) as missing on true
-- By the dashboard's rules (ADR 027), so the two agree: current employees of active clients,
-- each counted once per state they are in, in either domain; an archived client has none.
left join (
  select
    w.client_id,
    count(*)::integer as employees,
    (count(*) filter (where 'untrained' in (s.ssm_training_state, s.su_training_state)))::integer
      as untrained,
    (count(*) filter (where 'overdue' in (s.ssm_training_state, s.su_training_state)))::integer
      as overdue,
    (count(*) filter (where 'due' in (s.ssm_training_state, s.su_training_state)))::integer as due,
    (count(*) filter (
      where s.ssm_training_state in ('untrained', 'overdue')
        or s.su_training_state in ('untrained', 'overdue')
    ))::integer as attention,
    min(least(
      case when s.ssm_training_state in ('current', 'due') then s.ssm_training_due_on end,
      case when s.su_training_state in ('current', 'due') then s.su_training_due_on end
    )) as next_due_on,
    (count(*) filter (where s.ssm_test_state = 'pending' or s.su_test_state = 'pending'))::integer
      as tests_pending
  from public.organization_employee_states((select public.current_organization_id())) s
  join public.employees w on w.id = s.employee_id
  group by w.client_id
) t on t.client_id = c.id
left join (
  select b.client_id from public.documents_behind b group by b.client_id
) behind on behind.client_id = c.id
left join (
  select m.client_id from public.clients_missing_basic_data m group by m.client_id
) gaps on gaps.client_id = c.id
left join (
  select r.client_id, count(*)::integer as pending
  from public.signature_requests r
  where r.slot = 'trainee' and r.state = 'pending'
  group by r.client_id
) signatures on signatures.client_id = c.id
-- Owners only: for anyone else the policy hides every contract, and the column reads false.
left join public.service_contracts sc on sc.client_id = c.id;

comment on column public.client_list.fire_safety_generated_type_keys is
  'Type keys of the documents of the fire-safety set that have a revision; a dated type only its newest period, and only from the half-year that ended last.';
