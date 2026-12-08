-- A minor case shows its statements only while „S-au luat declarațiile” is ticked, so a case with
-- live statements keeps it ticked: requesting one ticks it, so does turning a case with them into a
-- minor one, and unticking it is refused.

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
      new.last_closed_at := old.closed_at;
    end if;
    if coalesce(new.route_override, new.suggested_route) = 'minor' and not new.minor_statements_taken
      and exists (
        select 1 from public.work_accident_statements
        where case_id = old.id and role <> 'medical_declaration' and state <> 'voided'
      ) then
      if old.minor_statements_taken then
        raise exception 'work_accident_minor_statements_in_use' using errcode = 'WAC09';
      end if;
      new.minor_statements_taken := true;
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

create function private.mark_minor_work_accident_statements_taken()
returns trigger language plpgsql set search_path = '' as $$
begin
  update public.work_accident_cases
  set minor_statements_taken = true
  where id = new.case_id
    and coalesce(route_override, suggested_route) = 'minor'
    and not minor_statements_taken
    and ending = 'none'
    and deleting_at is null;
  return new;
end;
$$;

revoke all on function private.mark_minor_work_accident_statements_taken() from public, anon, authenticated;

-- Before protect_statement (triggers fire by name), so the case row is write-locked before that
-- guard's share lock: two first statements of a case would otherwise deadlock upgrading it.
create trigger mark_minor_statements_taken
  before insert on public.work_accident_statements
  for each row when (new.role <> 'medical_declaration')
  execute function private.mark_minor_work_accident_statements_taken();

-- Again after the guard: a route change to minor that commits while the guard waits is invisible
-- to the first update, and that change could not see this uncommitted statement either.
create trigger mark_minor_statements_taken_after_guard
  after insert on public.work_accident_statements
  for each row when (new.role <> 'medical_declaration')
  execute function private.mark_minor_work_accident_statements_taken();
