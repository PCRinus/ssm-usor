-- The art. 134 declaration has no prescribed form, so no commission member files it or certifies a
-- typed copy (ADR 050). One live declaration answers a case's medical certificate.
create unique index work_accident_statements_medical_declaration_key
  on public.work_accident_statements (case_id)
  where role = 'medical_declaration' and state <> 'voided';

create function private.check_work_accident_medical_declaration()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'medical_declaration' and not exists (
    select 1 from public.work_accident_cases a
    where a.id = new.case_id and a.start = 'medical_certificate'
  ) then
    raise exception 'work_accident_declaration_without_certificate' using errcode = 'WAS07';
  end if;
  return new;
end;
$$;

create trigger check_medical_declaration before insert or update of role on public.work_accident_statements
  for each row execute function private.check_work_accident_medical_declaration();
