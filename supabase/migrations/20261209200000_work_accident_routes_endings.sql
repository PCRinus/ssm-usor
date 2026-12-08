alter table public.work_accident_evidence_files
  add column purpose text check (purpose in ('inspector_document', 'itm_report', 'minor_report', 'medical_certificate')),
  add column report_number text check (char_length(btrim(report_number)) between 1 and 150),
  add column report_received_on date,
  add constraint work_accident_evidence_report_metadata check (
    case when purpose = 'itm_report'
      then num_nonnulls(report_number, report_received_on) = 2
      else num_nonnulls(report_number, report_received_on) = 0
    end
  );

grant insert (purpose, report_number, report_received_on) on public.work_accident_evidence_files to authenticated;

alter table public.work_accident_cases add column itm_followup_at timestamptz;
grant update (itm_followup_at) on public.work_accident_cases to authenticated;

create function private.require_work_accident_followup()
returns trigger language plpgsql set search_path = '' as $$
begin
  update public.work_accident_cases
  set itm_followup_at = clock_timestamp(), itm_report_received_on = null
  where id = new.case_id;

  update public.work_accident_steps set completed_at = null
  where case_id = new.case_id
    and completed_at is not null
    and ((victim_id = new.id and step in ('fiam', 'fiam_annex'))
      or step in ('inspector_documents', 'itm_report', 'registers'));

  return new;
end;
$$;

revoke all on function private.require_work_accident_followup() from public, anon, authenticated;

create trigger require_itm_followup after update of consequence on public.work_accident_victims
  for each row when (
    old.consequence is distinct from new.consequence
    and new.consequence in ('confirmed_invalidity', 'death')
  )
  execute function private.require_work_accident_followup();

create function private.check_work_accident_archive()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.ending = 'declaration_archived' and new.deleting_at is not null then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  if old.ending <> 'declaration_archived' and new.ending = 'declaration_archived' and (
    not exists (
      select 1 from public.work_accident_evidence_files
      where case_id = new.id and purpose = 'medical_certificate' and ready_at is not null and deleting_at is null
    )
    or not exists (
      select 1 from public.work_accident_statements
      where case_id = new.id and role = 'medical_declaration'
        and ((state in ('signed', 'in_dossier') and signed_pdf_path is not null)
          or (state in ('on_paper', 'in_dossier') and paper_original_path is not null))
    )
  ) then
    raise exception 'work_accident_evidence_unavailable' using errcode = 'WAC04';
  end if;
  return new;
end;
$$;

revoke all on function private.check_work_accident_archive() from public, anon, authenticated;

create trigger check_declaration_archive before update of ending, deleting_at on public.work_accident_cases
  for each row execute function private.check_work_accident_archive();

create function private.sync_work_accident_itm_report_date()
returns trigger language plpgsql set search_path = '' as $$
begin
  update public.work_accident_cases a
  set itm_report_received_on = (
    select f.report_received_on
    from public.work_accident_evidence_files f
    where f.case_id = a.id and f.purpose = 'itm_report' and f.ready_at is not null and f.deleting_at is null
      and (a.itm_followup_at is null or f.created_at >= a.itm_followup_at)
      and not exists (
        select 1 from public.work_accident_evidence_files replacement
        where replacement.replaces_id = f.id and replacement.ready_at is not null and replacement.deleting_at is null
      )
    order by f.ready_at desc, f.id desc
    limit 1
  )
  where a.id = new.case_id and a.ending = 'none' and a.deleting_at is null;
  return new;
end;
$$;

revoke all on function private.sync_work_accident_itm_report_date() from public, anon, authenticated;

create trigger sync_itm_report_date
  after update of ready_at, deleting_at on public.work_accident_evidence_files
  for each row when (
    new.purpose = 'itm_report' and (old.ready_at is not null or new.ready_at is not null)
    and (new.ready_at is distinct from old.ready_at or new.deleting_at is distinct from old.deleting_at)
  )
  execute function private.sync_work_accident_itm_report_date();

alter policy owners_delete on public.work_accident_cases
  using (
    organization_id = (select public.current_organization_id())
    and (select public.is_organization_owner())
    and ending <> 'declaration_archived'
  );
