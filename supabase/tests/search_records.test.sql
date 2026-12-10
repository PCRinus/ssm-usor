begin;
select plan(22);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'search-owner-a@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'search-specialist-a@test', 'x', now(), '{"provider":"email"}', '{}', now(), now()),
  ('dddddddd-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'search-owner-b@test', 'x', now(), '{"provider":"email"}', '{}', now(), now());

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Search Org A'),
  ('22222222-0000-4000-8000-000000000002', 'Search Org B');

insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner'),
  ('bbbbbbbb-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'specialist'),
  ('dddddddd-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000002', 'owner');

insert into public.clients (id, organization_id, legal_name, cui, locality, address_line, stage, archived_at) values
  ('c1c1c1c1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Șantierul Naval SA', '1590082', 'Constanța', 'Str. Unică Secretă 99', 'client', null),
  ('c1c1c1c1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'Ofertă Nord SRL', '14399840', 'Cluj-Napoca', null, 'lead', null),
  ('c1c1c1c1-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', 'Arhiva Vest SRL', '18547290', 'Timișoara', null, 'client', now()),
  ('c1c1c1c1-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', 'Alfa SRL', '2100001', 'Iași', null, 'client', null),
  ('c1c1c1c1-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000001', 'Alfa Construct SRL', '2100002', 'Iași', null, 'client', null),
  ('c1c1c1c1-0000-4000-8000-000000000006', '11111111-0000-4000-8000-000000000001', 'Grup Alfa SRL', '2100003', 'Iași', null, 'client', null),
  ('c1c1c1c1-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000001', 'Malfatti SRL', '2100004', 'Iași', null, 'client', null),
  ('c1c1c1c1-0000-4000-8000-000000000008', '11111111-0000-4000-8000-000000000001', 'Alfa Delta SRL', '2100005', 'Iași', null, 'client', null),
  ('c1c1c1c1-0000-4000-8000-000000000009', '11111111-0000-4000-8000-000000000001', 'Alfa Gamma SRL', '2100006', 'Iași', null, 'client', null),
  ('c1c1c1c1-0000-4000-8000-000000000010', '11111111-0000-4000-8000-000000000001', 'Alfa Omega SRL', '2100007', 'Iași', null, 'client', null),
  ('c2c2c2c2-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'Șantierul Sud SA', '5022670', 'Galați', null, 'client', null);

insert into public.employees (id, organization_id, client_id, last_name, first_name, job_title, hired_at, employee_number, status, terminated_at, archived_at, cnp, email, phone, home_address) values
  ('e1e1e1e1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Țăranu', 'Ștefan', 'Sudor', '2020-03-01', 'A-17', 'active', null, null, '1800101010019', 'privat@exemplu.ro', '+40722111222', 'Str. Privată 12'),
  ('e1e1e1e1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Popescu', 'Ion', 'Electrician', '2021-04-01', 'M-402', 'active', null, null, null, null, null, null),
  ('e1e1e1e1-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Stefan', 'Mihai', 'Mecanic', '2019-01-10', null, 'terminated', '2024-06-01', null, null, null, null, null),
  ('e1e1e1e1-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Arhivat', 'Stefan', 'Operator', '2020-01-01', null, 'active', null, now(), null, null, null, null),
  ('e1e1e1e1-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000003', 'Vasile', 'Dan', 'Șofer', '2022-05-01', 'V-10', 'active', null, null, null, null, null, null),
  ('e1e1e1e1-0000-4000-8000-000000000006', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Ionescu', 'Pop', 'Operator', '2022-01-01', null, 'active', null, null, null, null, null, null),
  ('e1e1e1e1-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Apopei', 'Radu', 'Frezor', '2022-01-01', null, 'active', null, null, null, null, null, null),
  ('e2e2e2e2-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'c2c2c2c2-0000-4000-8000-000000000001', 'Popescu', 'Elena', 'Contabil', '2021-06-15', null, 'active', null, null, null, null, null, null);

-- Bypass the lead-protection triggers so this test can verify the join still hides a lead's workers from specialists.
set local session_replication_role = 'replica';
insert into public.job_positions (id, organization_id, client_id, name, staff_category)
values ('b1b1b1b1-0000-4000-8000-000000000099', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000002', 'Tehnician', 'execution');
insert into public.employees (id, organization_id, client_id, job_position_id, last_name, first_name, job_title, hired_at)
values ('e1e1e1e1-0000-4000-8000-000000000099', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000002', 'b1b1b1b1-0000-4000-8000-000000000099', 'Ofertescu', 'Nicu', 'Tehnician', '2023-02-01');
set local session_replication_role = 'origin';

select ok(
  not has_function_privilege('anon', 'public.search_records(text[], text[])', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.search_records(text[], text[])', 'EXECUTE'),
  'only authenticated can execute search_records'
);

create or replace function pg_temp.act_as(user_id text)
returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'app_metadata', '{"provider":"email"}'::jsonb)::text, true);
$$;

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select is(
  (select jsonb_agg(item->>'legal_name') from jsonb_array_elements(public.search_records(array['oferta'], array['oferta'])->'offers'->'items') as item),
  '["Ofertă Nord SRL"]'::jsonb,
  'owner finds offers in the offers group'
);

select is(
  (select jsonb_agg(item->>'last_name') from jsonb_array_elements(public.search_records(array['ofertescu'], array['ofertescu'])->'employees'->'items') as item),
  '["Ofertescu"]'::jsonb,
  'owner finds workers belonging to an offer'
);

select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000002');

select is(
  public.search_records(array['oferta'], array['oferta'])->'offers',
  '{"items": [], "more": false}'::jsonb,
  'specialist does not see offers'
);

select is(
  public.search_records(array['ofertescu'], array['ofertescu'])->'employees',
  '{"items": [], "more": false}'::jsonb,
  'specialist does not see workers of an offer'
);

select is(
  (select jsonb_agg(item->>'legal_name') from jsonb_array_elements(public.search_records(array['santierul'], array['santierul'])->'clients'->'items') as item),
  '["Șantierul Naval SA"]'::jsonb,
  'specialist still finds clients of their organization'
);

select pg_temp.act_as('dddddddd-0000-4000-8000-000000000003');

select is(
  public.search_records(array['alfa'], array['taranu']),
  '{"clients": {"items": [], "more": false}, "offers": {"items": [], "more": false}, "employees": {"items": [], "more": false}}'::jsonb,
  'another organization sees none of Org A''s clients, offers or workers'
);

select is(
  (select jsonb_agg(item->>'first_name') from jsonb_array_elements(public.search_records(array['popescu'], array['popescu'])->'employees'->'items') as item),
  '["Elena"]'::jsonb,
  'another organization sees only its own matching worker'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select is(
  (select jsonb_agg(item->>'last_name') from jsonb_array_elements(public.search_records(array['ștefan'], array['ștefan'])->'employees'->'items') as item),
  '["Stefan", "Țăranu"]'::jsonb,
  'diacritics match both ways, exclude archived employees, and rank prefix before word start'
);

select is(
  (select jsonb_agg(item->>'last_name') from jsonb_array_elements(public.search_records(array['popesku'], array['popesku'])->'employees'->'items') as item),
  '["Popescu"]'::jsonb,
  'near-spelling "popesku" finds Popescu Ion'
);

select is(
  public.search_records(array['1590083'], array['1590083'])->'clients',
  '{"items": [], "more": false}'::jsonb,
  'a CUI one digit off is not found'
);

select is(
  (select jsonb_agg(item->>'cui') from jsonb_array_elements(public.search_records(array['159008'], array['159008'])->'clients'->'items') as item),
  '["1590082"]'::jsonb,
  'an exact CUI substring matches'
);

select is(
  (select jsonb_agg(item->>'employee_number') from jsonb_array_elements(public.search_records(array['402'], array['402'])->'employees'->'items') as item),
  '["M-402"]'::jsonb,
  'a worker is found by marcă'
);

select is(
  public.search_records(array['403'], array['403'])->'employees',
  '{"items": [], "more": false}'::jsonb,
  'a marcă one digit off is not found'
);

select is(
  (
    select jsonb_build_object(
      'former', (item->>'former')::boolean,
      'client_archived', (item->>'client_archived')::boolean
    )
    from jsonb_array_elements(public.search_records(array['mihai'], array['mihai'])->'employees'->'items') as item
  ),
  '{"former": true, "client_archived": false}'::jsonb,
  'a former worker comes back flagged as former'
);

select is(
  (
    select jsonb_build_object(
      'archived', (item->>'archived')::boolean,
      'current_employee_count', (item->>'current_employee_count')::integer
    )
    from jsonb_array_elements(public.search_records(array['arhiva'], array['arhiva'])->'clients'->'items') as item
  ),
  '{"archived": true, "current_employee_count": 1}'::jsonb,
  'an archived client comes back flagged as archived with its active employee count'
);

select is(
  (
    select jsonb_build_object(
      'former', (item->>'former')::boolean,
      'client_archived', (item->>'client_archived')::boolean
    )
    from jsonb_array_elements(public.search_records(array['vasile'], array['vasile'])->'employees'->'items') as item
  ),
  '{"former": false, "client_archived": true}'::jsonb,
  'a worker of an archived client comes back flagged with client_archived'
);

select is(
  (select (item->>'current_employee_count')::integer from jsonb_array_elements(public.search_records(array['santierul'], array['santierul'])->'clients'->'items') as item),
  4,
  'current_employee_count counts only active non-archived employees'
);

select is(
  jsonb_build_object(
    'names', (select jsonb_agg(item->>'legal_name') from jsonb_array_elements(public.search_records(array['alfa'], array['alfa'])->'clients'->'items') as item),
    'more', (public.search_records(array['alfa'], array['alfa'])->'clients'->>'more')::boolean
  ),
  '{"names": ["Alfa SRL", "Alfa Delta SRL", "Alfa Gamma SRL", "Alfa Omega SRL", "Alfa Construct SRL"], "more": true}'::jsonb,
  'prefix matches rank before word-start and substring, shorter text breaks ties, capped at 5 with more'
);

select is(
  (select jsonb_agg(item->>'last_name') from jsonb_array_elements(public.search_records(array['pop'], array['pop'])->'employees'->'items') as item),
  '["Popescu", "Ionescu", "Apopei"]'::jsonb,
  'workers rank prefix before word-start before substring'
);

select is(
  public.search_records('{}'::text[], '{}'::text[]),
  '{"clients": {"items": [], "more": false}, "offers": {"items": [], "more": false}, "employees": {"items": [], "more": false}}'::jsonb,
  'empty term arrays return empty groups'
);

select is(
  jsonb_build_object(
    'cnp', public.search_records(array['1800101010019'], array['1800101010019']),
    'email', public.search_records(array['privat'], array['privat']),
    'phone', public.search_records(array['722111222'], array['722111222']),
    'address', public.search_records(array['secreta'], array['secreta'])
  ),
  '{
    "cnp": {"clients": {"items": [], "more": false}, "offers": {"items": [], "more": false}, "employees": {"items": [], "more": false}},
    "email": {"clients": {"items": [], "more": false}, "offers": {"items": [], "more": false}, "employees": {"items": [], "more": false}},
    "phone": {"clients": {"items": [], "more": false}, "offers": {"items": [], "more": false}, "employees": {"items": [], "more": false}},
    "address": {"clients": {"items": [], "more": false}, "offers": {"items": [], "more": false}, "employees": {"items": [], "more": false}}
  }'::jsonb,
  'CNP, email, phone and address are never searched'
);

select * from finish();
rollback;
