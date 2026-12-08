alter table public.work_accident_cases add column last_closed_at timestamptz;
revoke update (itm_followup_at) on public.work_accident_cases from authenticated;

drop trigger check_declaration_archive on public.work_accident_cases;
drop function private.check_work_accident_archive();

create or replace function public.protect_work_accident_case()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := clock_timestamp();
    if old.ending <> 'none' and new.ending <> 'none' and old.deleting_at is null and new.deleting_at is null then
      raise exception 'work_accident_closed' using errcode = 'WAC01';
    end if;
    if old.deleting_at is not null and new.deleting_at is distinct from old.deleting_at then
      raise exception 'work_accident_closed' using errcode = 'WAC01';
    end if;
    if old.ending <> 'none' and new.ending = 'none' then
      if not old.reopenable then
        raise exception 'work_accident_closed' using errcode = 'WAC01';
      end if;
      new.last_closed_at := old.closed_at;
    end if;
  end if;
  if tg_op = 'DELETE' or new.deleting_at is not null or new.ending = 'declaration_archived' then
    if old.communication_completed_at is not null
      or exists (select 1 from public.work_accident_sendings where case_id = old.id and step = 'communication') then
      raise exception 'work_accident_communicated' using errcode = 'WAC02';
    end if;
  end if;
  if old.ending = 'declaration_archived' and (tg_op = 'DELETE' or new.deleting_at is not null) then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  if tg_op = 'UPDATE' and old.ending <> 'declaration_archived' and new.ending = 'declaration_archived' and (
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
  if (tg_op = 'DELETE' or new.deleting_at is not null) and not (select public.is_organization_owner())
    and (select auth.uid()) is not null then
    raise insufficient_privilege;
  end if;
  return coalesce(new, old);
end;
$$;

create or replace function private.require_work_accident_followup()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and new.organization_id is distinct from public.current_organization_id() then
    raise insufficient_privilege;
  end if;
  update public.work_accident_cases
  set itm_followup_at = clock_timestamp(), itm_report_received_on = null
  where id = new.case_id and last_closed_at >= old.created_at;
  if not found then return new; end if;

  update public.work_accident_steps set completed_at = null
  where case_id = new.case_id
    and completed_at is not null
    and ((victim_id = new.id and step in ('fiam', 'fiam_annex'))
      or step in ('inspector_documents', 'itm_report', 'registers'));

  return new;
end;
$$;

drop trigger require_itm_followup on public.work_accident_victims;
create trigger require_itm_followup after update of consequence on public.work_accident_victims
  for each row when (
    old.consequence in ('temporary_incapacity', 'obvious_invalidity')
    and new.consequence in ('confirmed_invalidity', 'death')
  )
  execute function private.require_work_accident_followup();

create function public.paper_original_uploaded_at(public.work_accident_statements)
returns timestamptz
language sql stable set search_path = '' as $$
  select created_at from storage.objects
  where bucket_id = 'work-accident-statements' and name = $1.paper_original_path;
$$;

revoke all on function public.paper_original_uploaded_at(public.work_accident_statements) from public, anon;
grant execute on function public.paper_original_uploaded_at(public.work_accident_statements) to authenticated, service_role;
