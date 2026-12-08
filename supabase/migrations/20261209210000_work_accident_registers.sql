create table public.work_accident_register_followups (
  case_id uuid not null,
  victim_id uuid not null,
  started_at timestamptz not null,
  previous_consequence public.work_accident_consequence not null,
  previous_fiam_answers jsonb not null,
  previous_worker_facts_override jsonb not null,
  previous_periods jsonb not null,
  primary key (victim_id, started_at),
  constraint work_accident_register_followups_victim foreign key (victim_id, case_id)
    references public.work_accident_victims (id, case_id) on delete cascade
);

alter table public.work_accident_register_followups enable row level security;
revoke all on public.work_accident_register_followups from public, anon, authenticated;
grant select on public.work_accident_register_followups to authenticated, service_role;
create policy members_read on public.work_accident_register_followups for select to authenticated
  using (exists (
    select 1 from public.work_accident_victims v
    where v.id = work_accident_register_followups.victim_id
      and v.case_id = work_accident_register_followups.case_id
  ));

create or replace function private.require_work_accident_followup()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_started_at timestamptz := clock_timestamp();
begin
  if (select auth.uid()) is not null and new.organization_id is distinct from public.current_organization_id() then
    raise insufficient_privilege;
  end if;
  update public.work_accident_cases
  set itm_followup_at = v_started_at, itm_report_received_on = null
  where id = new.case_id and last_closed_at >= old.created_at;
  if not found then return new; end if;

  insert into public.work_accident_register_followups (
    case_id, victim_id, started_at, previous_consequence, previous_fiam_answers,
    previous_worker_facts_override, previous_periods
  )
  select new.case_id, new.id, v_started_at, old.consequence, old.fiam_answers,
    old.worker_facts_override, coalesce(jsonb_agg(jsonb_build_object(
      'started_on', p.started_on, 'ended_on', p.ended_on, 'outcome', p.outcome
    ) order by p.started_on), '[]'::jsonb)
  from public.work_accident_incapacity_periods p
  where p.victim_id = new.id and p.case_id = new.case_id;

  update public.work_accident_steps set completed_at = null
  where case_id = new.case_id
    and completed_at is not null
    and ((victim_id = new.id and step in ('fiam', 'fiam_annex'))
      or step in ('inspector_documents', 'itm_report', 'registers'));

  return new;
end;
$$;
