-- ADR 051, step 1 and the store of step 2: what the semi-annual report to the ITM needs from the
-- organization, and one row per report.

alter table public.organizations
  add column postal_code text
    constraint organizations_postal_code_format check (postal_code ~ '^[0-9]{6}$'),
  -- The address the report prints; the invoice address is the subscription's and not used for it.
  add column email text
    constraint organizations_email_format
    check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  add column trade_register_date date,
  add column head_of_service_name text
    constraint organizations_head_of_service_name_length
    check (char_length(btrim(head_of_service_name)) between 2 and 160),
  -- Not a foreign key to organization_members: a second path between the two tables would make
  -- PostgREST's embeds of organizations from organization_members ambiguous.
  add column head_of_service_user_id uuid references auth.users (id) on delete set null;

comment on column public.organizations.head_of_service_name is
  'The head of the external service (conducătorul serviciului extern), who signs the semi-annual report beside the certificate holder. A name, not a member role (ADR 051).';
comment on column public.organizations.head_of_service_user_id is
  'The member the head of the service is, so they can sign in the app; null for someone who does not use it. Cleared when the membership ends; the name stays.';

create function public.check_head_of_service_member()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.head_of_service_user_id is not null and not exists (
    select 1 from public.organization_members m
    where m.user_id = new.head_of_service_user_id and m.organization_id = new.id
  ) then
    raise check_violation using
      message = 'The head of the service must be a member of the organization.',
      constraint = 'organizations_head_of_service_member';
  end if;
  return new;
end;
$$;

revoke all on function public.check_head_of_service_member() from public, anon, authenticated;

create trigger check_head_of_service_member
  before insert or update of head_of_service_user_id on public.organizations
  for each row execute function public.check_head_of_service_member();

-- Definer: whoever ends a membership may not write the organization's row.
create function public.clear_head_of_service_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.organizations
  set head_of_service_user_id = null
  where id = old.organization_id and head_of_service_user_id = old.user_id;
  return null;
end;
$$;

revoke all on function public.clear_head_of_service_member() from public, anon, authenticated;

create trigger clear_head_of_service_member
  after delete or update of organization_id on public.organization_members
  for each row execute function public.clear_head_of_service_member();

grant update (postal_code, email, trade_register_date, head_of_service_name, head_of_service_user_id)
  on table public.organizations to authenticated;

create type public.itm_report_format as enum ('standard', 'timis', 'bihor', 'caras_severin', 'brasov');

create table public.itm_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  year smallint not null constraint itm_reports_year_range check (year between 2000 and 2100),
  half smallint not null constraint itm_reports_half_known check (half in (1, 2)),
  -- Null: the default for the county of the organization's registered office, as it is then.
  format public.itm_report_format,
  -- Footnote *1) of anexa nr. 10: the service's own outgoing number and date.
  report_number text
    constraint itm_reports_report_number_length check (char_length(btrim(report_number)) between 1 and 40),
  report_date date,
  -- Per-cell overrides and per-client inclusions, in the shape the API validates.
  overrides jsonb not null default '{}'
    constraint itm_reports_overrides_object check (jsonb_typeof(overrides) = 'object'),
  -- The report as it stood when signing started or it was marked sent; shown instead of the
  -- computed values from then on.
  frozen jsonb constraint itm_reports_frozen_object check (jsonb_typeof(frozen) = 'object'),
  frozen_at timestamptz,
  sent_on date,
  itm_registration_number text
    constraint itm_reports_itm_registration_number_length
    check (char_length(btrim(itm_registration_number)) between 1 and 60),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint itm_reports_semester_key unique (organization_id, year, half),
  constraint itm_reports_frozen_with_time check ((frozen is null) = (frozen_at is null)),
  constraint itm_reports_sent_is_frozen check (sent_on is null or frozen is not null),
  constraint itm_reports_registration_when_sent check (itm_registration_number is null or sent_on is not null),
  -- A semester's report is sent after it ends: from 1 July or from 1 January.
  constraint itm_reports_sent_after_semester check (
    sent_on is null or sent_on >= make_date(year + half - 1, case when half = 1 then 7 else 1 end, 1)
  )
);

comment on table public.itm_reports is
  'The semi-annual activity report to the ITM (ADR 051): what an owner typed or overrode, its format and whether it was sent. The values are computed from the records. Owners only.';

create trigger itm_reports_set_updated_at before update on public.itm_reports
  for each row execute function public.set_updated_at();

alter table public.itm_reports enable row level security;
revoke all on table public.itm_reports from anon;
revoke update, delete, truncate on table public.itm_reports from authenticated;
grant update (format, report_number, report_date, overrides, frozen, frozen_at, sent_on, itm_registration_number)
  on table public.itm_reports to authenticated;

create policy "owners read their organization's reports"
  on public.itm_reports for select to authenticated
  using (organization_id = (select public.current_organization_id()) and (select public.is_organization_owner()));

create policy "owners start their organization's reports"
  on public.itm_reports for insert to authenticated
  with check (organization_id = (select public.current_organization_id()) and (select public.is_organization_owner()));

create policy "owners change their organization's reports"
  on public.itm_reports for update to authenticated
  using (organization_id = (select public.current_organization_id()) and (select public.is_organization_owner()))
  with check (organization_id = (select public.current_organization_id()) and (select public.is_organization_owner()));

create trigger audit_insert after insert on public.itm_reports
  referencing new table as new_rows for each statement execute function audit.record_changes('id', 'format', 'sent_on');
create trigger audit_update after update on public.itm_reports
  referencing old table as old_rows new table as new_rows for each statement execute function audit.record_changes('id', 'format', 'sent_on');
create trigger audit_delete after delete on public.itm_reports
  referencing old table as old_rows for each statement execute function audit.record_changes('id', 'format', 'sent_on');
