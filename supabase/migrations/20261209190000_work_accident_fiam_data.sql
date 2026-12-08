-- The FIAM answers (Ordinul 3/2007 annexes 1 and 2) the app holds nowhere else: the codes of
-- sections J and K and the few facts of the form the case, the client and the worker lack. One
-- set per victim, validated by the API against the order's code lists.
alter table public.work_accident_victims
  add column fiam_answers jsonb not null default '{}'
    check (jsonb_typeof(fiam_answers) = 'object');

grant update (fiam_answers) on public.work_accident_victims to authenticated;
