insert into public.legal_acts (id, name, portal_id, verified_consolidated_on)
values
  ('lege-418-2004', 'Legea 418/2004', 56279, '2007-03-24'),
  ('oug-195-2005', 'O.U.G. 195/2005', 67634, '2022-04-07'),
  ('oug-92-2021', 'O.U.G. 92/2021', 245846, '2026-07-11')
on conflict (id) do nothing;
