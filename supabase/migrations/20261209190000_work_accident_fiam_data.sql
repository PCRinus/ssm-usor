-- The FIAM answers (Ordinul 3/2007 annexes 1 and 2) the app holds nowhere else: the codes of
-- sections J and K and the few facts of the form the case, the client and the worker lack. One
-- set per victim, validated by the API against the order's code lists.
alter table public.work_accident_victims
  add column fiam_answers jsonb not null default '{}'
    check (jsonb_typeof(fiam_answers) = 'object')
    constraint work_accident_victims_fiam_answers_size check (octet_length(fiam_answers::text) <= 16384);

grant update (fiam_answers) on public.work_accident_victims to authenticated;

alter table public.work_accident_cases
  add column fiam_answers jsonb not null default '{}'
    constraint work_accident_cases_fiam_answers_size
    check (jsonb_typeof(fiam_answers) = 'object' and octet_length(fiam_answers::text) <= 4096);

grant update (fiam_answers) on public.work_accident_cases to authenticated;

create function public.save_work_accident_fiam(
  p_client_id uuid, p_case_id uuid, p_victim_id uuid, p_expected_updated_at timestamptz,
  p_case_answers jsonb default null, p_answers jsonb default null
)
returns void language plpgsql set search_path = '' as $$
declare
  v_case public.work_accident_cases;
begin
  select * into v_case from public.work_accident_cases
  where id = p_case_id and client_id = p_client_id for no key update;
  if not found then raise no_data_found; end if;
  if v_case.ending <> 'none' or v_case.deleting_at is not null then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  if v_case.updated_at is distinct from p_expected_updated_at then
    raise exception 'work_accident_changed' using errcode = 'WAC05';
  end if;
  if not exists (
    select 1 from public.work_accident_victims v
    where v.id = p_victim_id and v.case_id = p_case_id and v.registering_employer_name is null
  ) then raise no_data_found; end if;
  if p_case_answers is not null then
    update public.work_accident_cases set fiam_answers = p_case_answers where id = p_case_id;
  end if;
  if p_answers is not null then
    update public.work_accident_victims
    set fiam_answers = p_answers
    where id = p_victim_id and case_id = p_case_id;
  end if;
end;
$$;
revoke all on function public.save_work_accident_fiam(uuid, uuid, uuid, timestamptz, jsonb, jsonb)
  from public, anon;
grant execute on function public.save_work_accident_fiam(uuid, uuid, uuid, timestamptz, jsonb, jsonb)
  to authenticated;
