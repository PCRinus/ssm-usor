insert into public.legal_acts (id, name, portal_id, verified_consolidated_on)
values ('ordin-3-2007', 'Ordinul 3/2007', 79176, null)
on conflict (id) do nothing;
