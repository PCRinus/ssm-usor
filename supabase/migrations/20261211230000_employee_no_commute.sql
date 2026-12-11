-- A worker who does not commute is answered with 0 minutes: the copy of the risk-factor sheet
-- (ADR 048) prints "NAVETĂ: nu" from it, and null stays "not known yet".
alter table public.employees
  drop constraint employees_commute_minutes_range,
  add constraint employees_commute_minutes_range check (commute_minutes between 0 and 600);

comment on column public.employees.commute_minutes is
  'The normal duration of the commute, one way, in minutes; 0 for a worker who does not commute, null while not known.';
