-- The suggestions a specialist set aside on a post's risk-factor sheet (ADR 048).

create function public.text_items_match(p_items text[], p_pattern text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(bool_and(item is not null and item ~ p_pattern), true) from unnest(p_items) as item;
$$;

revoke all on function public.text_items_match(text[], text) from public, anon;
grant execute on function public.text_items_match(text[], text) to authenticated, service_role;

alter table public.job_position_risk_sheets
  add column dismissed_suggestions text[] not null default '{}'
    constraint job_position_risk_sheets_dismissed_suggestions_ids check (
      cardinality(dismissed_suggestions) <= 1000
      and public.text_items_match(dismissed_suggestions, '^[0-9a-f]{16}$')
    );

comment on table public.job_position_risk_sheets is
  'A job position''s answers for its risk-factor sheet, printed in document 14 (ADR 048). No row until the first answer or the first dismissed suggestion.';
comment on column public.job_position_risk_sheets.dismissed_suggestions is
  'Ids the API derives from the question, the value and the wording a suggestion was read from, so a new wording is suggested again.';

-- `updated_at` is when the answers changed, which a dismissed suggestion does not do.
drop trigger job_position_risk_sheets_set_updated_at on public.job_position_risk_sheets;
create trigger job_position_risk_sheets_set_updated_at before update of answers on public.job_position_risk_sheets
  for each row execute function public.set_updated_at();

grant insert (dismissed_suggestions), update (dismissed_suggestions)
  on table public.job_position_risk_sheets to authenticated;

-- In one statement, so two suggestions dismissed at once are both kept.
create function public.dismiss_risk_sheet_suggestion(p_job_position_id uuid, p_suggestion_id text)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.job_position_risk_sheets as s (job_position_id, organization_id, client_id, answers, dismissed_suggestions)
  select p.id, p.organization_id, p.client_id, '{}', array[p_suggestion_id]
  from public.job_positions p
  where p.id = p_job_position_id
  on conflict (job_position_id) do update
    set dismissed_suggestions = array_append(s.dismissed_suggestions, p_suggestion_id)
    where not p_suggestion_id = any (s.dismissed_suggestions);
$$;

create function public.restore_risk_sheet_suggestion(p_job_position_id uuid, p_suggestion_id text)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.job_position_risk_sheets
  set dismissed_suggestions = array_remove(dismissed_suggestions, p_suggestion_id)
  where job_position_id = p_job_position_id and p_suggestion_id = any (dismissed_suggestions);
$$;

revoke all on function public.dismiss_risk_sheet_suggestion(uuid, text) from public, anon;
revoke all on function public.restore_risk_sheet_suggestion(uuid, text) from public, anon;
grant execute on function public.dismiss_risk_sheet_suggestion(uuid, text) to authenticated;
grant execute on function public.restore_risk_sheet_suggestion(uuid, text) to authenticated;
