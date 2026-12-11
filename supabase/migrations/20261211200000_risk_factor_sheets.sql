-- The answers behind the risk-factor sheets of H.G. 355/2007 annex 3 (ADR 048). The contract
-- (`riskSheetAnswersSchema`) owns the questions and what counts as answered; the database keeps
-- them whole, so a question added later needs no migration.

create table public.job_position_risk_sheets (
  job_position_id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  client_id uuid not null references public.clients (id) on delete restrict,
  answers jsonb not null
    constraint job_position_risk_sheets_answers_object check (jsonb_typeof(answers) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint job_position_risk_sheets_position_in_client
    foreign key (job_position_id, client_id) references public.job_positions (id, client_id) on delete cascade,
  constraint job_position_risk_sheets_client_in_organization
    foreign key (client_id, organization_id) references public.clients (id, organization_id) on delete restrict
);

create index job_position_risk_sheets_client_id_idx on public.job_position_risk_sheets (client_id);
create index job_position_risk_sheets_organization_id_idx on public.job_position_risk_sheets (organization_id);

comment on table public.job_position_risk_sheets is
  'A job position''s answers for its risk-factor sheet, printed in document 14 (ADR 048). No row until the first answer.';
comment on column public.job_position_risk_sheets.answers is
  'The answers by question. A question that is null or missing is unanswered, which is a gap, never a "no".';

-- The API saves with `updated_at` as the version it read, so this trigger is also what keeps two
-- saves at the same time from losing an answer.
create trigger job_position_risk_sheets_set_updated_at before update on public.job_position_risk_sheets
  for each row execute function public.set_updated_at();

create trigger job_position_risk_sheets_protect_archived_client
  before insert or update or delete on public.job_position_risk_sheets
  for each row execute function public.protect_rows_of_archived_client();

alter table public.job_position_risk_sheets enable row level security;
revoke all on table public.job_position_risk_sheets from anon;

create policy "members read their risk-factor sheets"
  on public.job_position_risk_sheets for select to authenticated
  using (organization_id = (select public.current_organization_id()));

create policy "members answer risk-factor sheets for their active clients"
  on public.job_position_risk_sheets for insert to authenticated
  with check (
    organization_id = (select public.current_organization_id())
    and exists (
      select 1 from public.clients c
      where c.id = client_id
        and c.organization_id = (select public.current_organization_id())
        and c.archived_at is null
    )
  );

create policy "members update their risk-factor sheets"
  on public.job_position_risk_sheets for update to authenticated
  using (organization_id = (select public.current_organization_id()))
  with check (organization_id = (select public.current_organization_id()));

-- `updated_at` is the version a save compares, so only the trigger and the default ever write it.
revoke insert, update on table public.job_position_risk_sheets from authenticated;
grant insert (job_position_id, organization_id, client_id, answers)
  on table public.job_position_risk_sheets to authenticated;
grant update (answers) on table public.job_position_risk_sheets to authenticated;

create function public.text_items_distinct(p_items text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select count(distinct item) = count(*) from unnest(p_items) as item;
$$;

revoke all on function public.text_items_distinct(text[]) from public, anon;
grant execute on function public.text_items_distinct(text[]) to authenticated, service_role;

alter table public.client_workplaces
  add column sanitary_facilities text[]
    constraint client_workplaces_sanitary_facilities_known check (
      sanitary_facilities <@ array['changing_room', 'washbasin', 'toilet', 'shower', 'dining_room', 'rest_area']
      and public.text_items_distinct(sanitary_facilities)
    ),
  add column other_sanitary_facilities text
    constraint client_workplaces_other_sanitary_facilities_length
    check (char_length(btrim(other_sanitary_facilities)) between 1 and 300),
  add column sufficient_lighting boolean,
  add column lighting_kind text
    constraint client_workplaces_lighting_kind_known check (lighting_kind in ('natural', 'artificial', 'mixed')),
  add column room_size_varies boolean,
  add column room_length_m numeric(5, 1)
    constraint client_workplaces_room_length_range check (room_length_m between 0.5 and 1000),
  add column room_width_m numeric(5, 1)
    constraint client_workplaces_room_width_range check (room_width_m between 0.5 and 1000),
  add column room_height_m numeric(5, 1)
    constraint client_workplaces_room_height_range check (room_height_m between 0.5 and 1000);

comment on column public.client_workplaces.sanitary_facilities is
  'Printed on the risk-factor sheets of the posts that work here (ADR 048). Null is unanswered; an empty list is an answer.';
comment on column public.client_workplaces.room_size_varies is
  'True when the work is done in several rooms, which have no one size.';

create or replace view public.client_workplace_list
with (security_invoker = true)
as
select
  w.id,
  w.organization_id,
  w.client_id,
  w.name,
  w.is_registered_office,
  w.office_has_activity,
  w.county_code,
  w.locality,
  w.address_line,
  w.activity,
  w.kind,
  w.floor_area_m2,
  w.extinguisher_norm,
  w.assembly_point,
  w.combustible_materials,
  w.ignition_sources,
  w.fire_risk_equipment,
  w.specific_measures,
  w.archived_at,
  w.created_at,
  w.updated_at,
  coalesce(e.current_employee_count, 0) as current_employee_count,
  w.sanitary_facilities,
  w.other_sanitary_facilities,
  w.sufficient_lighting,
  w.lighting_kind,
  w.room_size_varies,
  w.room_length_m,
  w.room_width_m,
  w.room_height_m
from public.client_workplaces w
left join (
  select workplace_id, client_id, count(*)::integer as current_employee_count
  from public.employees
  where workplace_id is not null and status = 'active' and archived_at is null
  group by workplace_id, client_id
) e on e.workplace_id = w.id and e.client_id = w.client_id;
