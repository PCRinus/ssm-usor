insert into public.legal_acts (id, name, portal_id, verified_consolidated_on)
values ('hg-537-2004', 'H.G. 537/2004', 51521, '2004-07-30')
on conflict (id) do nothing;
