begin;
select plan(52);

delete from public.radar_organizations;
delete from public.radar_localities;
delete from public.radar_settings;
delete from public.radar_dismissals;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select v.id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v.email, '', now(), '{"provider":"email"}', '{}', now(), now()
from (values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'owner-a@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'specialist-a@example.com'),
  ('dddddddd-0000-4000-8000-000000000001', 'owner-b@example.com')
) as v (id, email);

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Org A'),
  ('22222222-0000-4000-8000-000000000002', 'Org B');

insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'owner'),
  ('bbbbbbbb-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'specialist'),
  ('dddddddd-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'owner');

insert into public.radar_organizations (cui, name, county_code, locality, lat, lon, position_precision, phone, phone_source) values
  ('1590082', 'Brutăria Exemplu S.R.L.', 'SV', 'Rădăuți', 47.8445, 25.9187, 'locality', '0230 000 000', 'overture');

insert into public.radar_signals (cui, kind, happened_on, expires_on, facts, source, source_ref) values
  ('1590082', 'angajeaza', '2026-12-01', '2027-01-15', '{"occupation": "brutar", "openPositions": 2}', 'anofm', '9001');

insert into public.radar_localities (county_code, name, name_key, lat, lon) values
  ('SV', 'Rădăuți', 'radauti', 47.8445, 25.9187);

insert into public.radar_settings (organization_id, county_codes) values
  ('22222222-0000-4000-8000-000000000002', '{SV}');

insert into public.radar_dismissals (organization_id, cui) values
  ('22222222-0000-4000-8000-000000000002', '1590082');

create or replace function pg_temp.act_as(user_id text)
returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'app_metadata', '{"provider":"email"}'::jsonb)::text, true);
$$;


select throws_ok(
  $$ insert into public.radar_organizations (cui, name, county_code, locality, phone) values ('14399840', 'Fără sursă', 'SV', 'Suceava', '0230 111 111') $$,
  '23514', null, 'a contact is not stored without its source'
);

select throws_ok(
  $$ insert into public.radar_organizations (cui, name, county_code, locality, lat, lon) values ('14399840', 'Fără precizie', 'SV', 'Suceava', 47.65, 26.25) $$,
  '23514', null, 'a position is not stored without its precision'
);

select throws_ok(
  $$ insert into public.radar_signals (cui, kind, happened_on, expires_on, facts, source, source_ref) values ('1590082', 'angajeaza', '2026-12-01', '2027-01-15', '{}', 'anofm', '9001') $$,
  '23505', null, 'a source''s reference is stored once'
);

select throws_ok(
  $$ insert into public.radar_signals (cui, kind, happened_on, expires_on, facts, source, source_ref) values ('1590082', 'licitatie', '2026-12-01', '2027-01-15', '{}', 'seap', '1') $$,
  '23514', null, 'a signal has one of the four kinds'
);

select throws_ok(
  $$ insert into public.radar_signals (cui, kind, happened_on, expires_on, facts, source, source_ref, strength) values ('1590082', 'angajeaza', '2026-12-01', '2027-01-15', '{}', 'anofm', '9002', 3) $$,
  '23514', null, 'a signal is strong or ordinary'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select throws_ok($$ select count(*) from public.radar_organizations $$, '42501', null, 'an owner does not read the organisations directly');
select throws_ok($$ select count(*) from public.radar_signals $$, '42501', null, 'nor the signals');
select throws_ok($$ select count(*) from public.radar_localities $$, '42501', null, 'nor the localities');
select throws_ok(
  $$ insert into public.radar_localities (county_code, name, name_key, lat, lon) values ('SV', 'Suceava', 'suceava', 47.65, 26.25) $$,
  '42501', null, 'nor writes them'
);


select is_empty($$ select 1 from public.radar_settings $$, 'an owner does not see another organization''s settings');

select lives_ok(
  $$ insert into public.radar_settings (organization_id, county_codes, office_lat, office_lon) values ('11111111-0000-4000-8000-000000000001', '{SV,BT}', 47.65, 26.25) $$,
  'an owner saves the zone'
);

select is(
  (select updated_by::text from public.radar_settings),
  'aaaaaaaa-0000-4000-8000-000000000001',
  'with who saved it'
);

select lives_ok(
  $$ update public.radar_settings set disabled_kinds = '{crestere}', last_visit_at = now() $$,
  'an owner turns a kind off and records a visit'
);

select throws_ok(
  $$ update public.radar_settings set county_codes = '{XX}' $$,
  '23514', null, 'a zone holds only county codes'
);

select throws_ok(
  $$ update public.radar_settings set county_codes = '{}' $$,
  '23514', null, 'and at least one'
);

select throws_ok(
  $$ update public.radar_settings set disabled_kinds = '{licitatie}' $$,
  '23514', null, 'only known kinds are turned off'
);

select throws_ok(
  $$ update public.radar_settings set office_lon = null $$,
  '23514', null, 'an office has both coordinates or none'
);


select is_empty($$ select 1 from public.radar_dismissals $$, 'an owner does not see what another organization ignores');

select lives_ok(
  $$ insert into public.radar_dismissals (organization_id, cui) values ('11111111-0000-4000-8000-000000000001', '1590082') $$,
  'an owner ignores an organisation'
);

select lives_ok(
  $$ delete from public.radar_dismissals where cui = '1590082' $$,
  'and stops ignoring it'
);

select lives_ok(
  $$ insert into public.radar_dismissals (organization_id, cui) values ('11111111-0000-4000-8000-000000000001', '1590082'), ('11111111-0000-4000-8000-000000000001', '1590082')
     on conflict (organization_id, cui) do nothing $$,
  'ignoring it twice, as the API asks, changes nothing'
);

select lives_ok(
  $$ insert into public.radar_settings (organization_id, county_codes, disabled_kinds) values ('11111111-0000-4000-8000-000000000001', '{SV}', '{}')
     on conflict (organization_id) do update set county_codes = excluded.county_codes, disabled_kinds = excluded.disabled_kinds $$,
  'an owner saves the zone over the one saved, as the API asks'
);

select is(
  (select county_codes from public.radar_settings),
  '{SV}'::text[],
  'and the zone is the new one'
);

select lives_ok(
  $$ insert into public.radar_settings (organization_id, last_visit_at) values ('11111111-0000-4000-8000-000000000001', now())
     on conflict (organization_id) do update set last_visit_at = excluded.last_visit_at $$,
  'an owner records a visit, as the API asks'
);

select is(
  (select county_codes from public.radar_settings),
  '{SV}'::text[],
  'and the saved zone stays'
);

reset role;
delete from public.radar_settings where organization_id = '11111111-0000-4000-8000-000000000001';
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');

select lives_ok(
  $$ insert into public.radar_settings (organization_id, last_visit_at) values ('11111111-0000-4000-8000-000000000001', now())
     on conflict (organization_id) do update set last_visit_at = excluded.last_visit_at $$,
  'a visit before any zone is saved'
);

select is(
  (select county_codes from public.radar_settings),
  null::text[],
  'leaves the zone unsaved, to be worked out from the organization when read'
);

select throws_ok(
  $$ update public.radar_settings set office_lat = 47.65, office_lon = 26.25 $$,
  '23514', null, 'an office is saved only with a zone'
);

delete from public.radar_dismissals where cui = '1590082';

select throws_ok(
  $$ insert into public.radar_dismissals (organization_id, cui) values ('22222222-0000-4000-8000-000000000002', '14399840') $$,
  '42501', null, 'an owner does not ignore an organisation for another organization'
);

reset role;
insert into public.radar_dismissals (organization_id, cui) values ('11111111-0000-4000-8000-000000000001', '1590082');
select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000001');

select is_empty($$ select 1 from public.radar_settings $$, 'a specialist does not see the zone');
select is_empty($$ select 1 from public.radar_dismissals $$, 'nor the ignored organisations');

select throws_ok(
  $$ insert into public.radar_dismissals (organization_id, cui) values ('11111111-0000-4000-8000-000000000001', '14399840') $$,
  '42501', null, 'nor ignores one'
);

reset role;
delete from public.radar_organizations where cui = '1590082';
select is(
  (select count(*)::int from public.radar_dismissals where cui = '1590082'),
  2,
  'an ignored organisation stays ignored after the import drops it'
);

insert into public.radar_organizations (cui, name, county_code, locality, lat, lon, position_precision) values
  ('14399840', 'Ștefănescu Construct S.R.L.', 'SV', 'Suceava', 47.6514, 26.2556, 'exact'),
  ('18547290', 'Alfa Logistic S.R.L.', 'SV', 'Vatra Dornei', 47.3461, 25.3594, 'locality'),
  ('22', 'Beta Brutărie S.R.L.', 'SV', 'Suceava', null, null, null),
  ('33', 'Gama Expirată S.R.L.', 'SV', 'Suceava', 47.65, 26.25, 'exact'),
  ('44', 'Delta Botoșani S.R.L.', 'BT', 'Botoșani', 47.74, 26.66, 'exact'),
  ('55', 'Epsilon Ignorată S.R.L.', 'SV', 'Suceava', 47.65, 26.25, 'exact'),
  ('66', 'Zeta Arhivată S.R.L.', 'SV', 'Suceava', 47.65, 26.25, 'exact');

insert into public.radar_signals (cui, kind, happened_on, expires_on, facts, source, source_ref, first_seen_at) values
  ('14399840', 'angajeaza', current_date - 1, current_date + 30, '{}', 'anofm', 't1', now() - interval '1 hour'),
  ('14399840', 'crestere', current_date - 100, current_date + 265, '{}', 'mf', 't2', now() - interval '30 days'),
  ('18547290', 'firma_noua', current_date - 1, current_date + 364, '{}', 'onrc', 't3', now() - interval '2 days'),
  ('22', 'crestere', current_date - 5, current_date + 360, '{}', 'mf', 't4', now() - interval '5 days'),
  ('33', 'angajeaza', current_date - 40, current_date - 2, '{}', 'anofm', 't5', now() - interval '40 days'),
  ('44', 'angajeaza', current_date, current_date + 30, '{}', 'anofm', 't6', now()),
  ('55', 'angajeaza', current_date, current_date + 30, '{}', 'anofm', 't7', now()),
  ('66', 'achizitie', current_date - 3, current_date + 362, '{}', 'seap', 't8', now());

insert into public.radar_dismissals (organization_id, cui) values ('11111111-0000-4000-8000-000000000001', '55');

insert into public.clients (id, organization_id, legal_name, cui, stage, archived_at) values
  ('c1c1c1c1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Ștefănescu Construct S.R.L.', '14399840', 'lead', null),
  ('c1c1c1c1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'Zeta Arhivată S.R.L.', '66', 'client', now());

create or replace function pg_temp.radar(
  p_kinds text[] default '{angajeaza,firma_noua,crestere,achizitie}',
  p_max_km double precision default null,
  p_terms text[] default '{}',
  p_dismissed boolean default false,
  p_offset integer default 0,
  p_limit integer default 25,
  p_office_lat double precision default 47.6514,
  p_office_lon double precision default 26.2556
)
returns jsonb language sql as $$
  select public.radar_results(
    '11111111-0000-4000-8000-000000000001', '{SV}', p_kinds, p_terms, p_dismissed, p_offset, p_limit, p_office_lat, p_office_lon, p_max_km
  );
$$;

create or replace function pg_temp.cuis(p_result jsonb)
returns text[] language sql as $$
  select coalesce(array_agg(item.value ->> 'cui' order by item.ordinality), '{}') from jsonb_array_elements(p_result -> 'items') with ordinality as item (value, ordinality);
$$;

select is(
  pg_temp.cuis(pg_temp.radar()),
  array['18547290', '14399840', '66', '22'],
  'the zone''s organisations with a live signal, newest signal first, then by name; not the expired, the other county or the ignored'
);

select is((pg_temp.radar() ->> 'total')::int, 4, 'with their total');

select is(
  pg_temp.cuis(pg_temp.radar(p_kinds => '{crestere}')),
  array['22', '14399840'],
  'only the kinds asked for count'
);

select is(
  (select jsonb_agg(signal ->> 'kind') from jsonb_array_elements(pg_temp.radar() -> 'items' -> 1 -> 'signals') as signal),
  '["angajeaza", "crestere"]'::jsonb,
  'an organisation carries its live signals, newest first'
);

select is(
  (select jsonb_agg(signal ->> 'kind') from jsonb_array_elements(pg_temp.radar(p_kinds => '{angajeaza}') -> 'items' -> 0 -> 'signals') as signal),
  '["angajeaza"]'::jsonb,
  'of the kinds asked for only'
);

select is(pg_temp.cuis(pg_temp.radar(p_dismissed => true)), array['55'], 'the ignored ones, when asked for');

select is(
  pg_temp.radar() -> 'items' -> 1 -> 'existing',
  '{"client_id": "c1c1c1c1-0000-4000-8000-000000000001", "stage": "lead"}'::jsonb,
  'an organisation that is already an offer says so'
);

select is(
  pg_temp.radar() -> 'items' -> 2 -> 'existing',
  'null'::jsonb,
  'an archived client does not count'
);

select is(
  pg_temp.cuis(pg_temp.radar(p_max_km => 10)),
  array['14399840', '66'],
  'a distance leaves out the farther ones and those without a position'
);

select ok(
  (pg_temp.radar() -> 'items' -> 0 ->> 'distance_km')::float between 70 and 80,
  'the distance is measured from the office'
);

select is(
  pg_temp.radar(p_office_lat => null, p_office_lon => null) -> 'items' -> 0 -> 'distance_km',
  'null'::jsonb,
  'without an office there is no distance'
);

select is(
  pg_temp.cuis(pg_temp.radar(p_terms => '{stefanescu}')) || pg_temp.cuis(pg_temp.radar(p_terms => '{1854}')),
  array['14399840', '18547290'],
  'a search matches the name without diacritics, or the CUI'
);

select is(
  pg_temp.cuis(pg_temp.radar(p_offset => 1, p_limit => 2)),
  array['14399840', '66'],
  'a page of them'
);

select is(
  (select jsonb_agg(point ->> 'cui') from jsonb_array_elements(pg_temp.radar(p_offset => 1, p_limit => 2) -> 'points') as point),
  '["18547290", "14399840", "66"]'::jsonb,
  'and a point for every one with a position, not only the page'
);

insert into public.radar_signals (cui, kind, happened_on, expires_on, facts, source, source_ref, strength) values
  ('66', 'angajeaza', current_date - 50, current_date + 10, '{}', 'anofm', 't9', 2),
  ('22', 'angajeaza', current_date - 2, current_date - 1, '{}', 'anofm', 't10', 2),
  ('22', 'firma_noua', current_date - 60, current_date + 300, '{}', 'onrc', 't11', 2);

select is(
  pg_temp.cuis(pg_temp.radar()),
  array['66', '22', '18547290', '14399840'],
  'an organisation with a strong live signal comes before the newer ordinary ones'
);

select is(
  pg_temp.cuis(pg_temp.radar(p_kinds => '{angajeaza,crestere,achizitie}')),
  array['66', '14399840', '22'],
  'an expired strong signal, or one of a kind not asked for, does not lift it'
);

select is(
  (select jsonb_agg(point ->> 'cui') from jsonb_array_elements(pg_temp.radar(p_limit => 1) -> 'points') as point),
  '["66", "18547290", "14399840"]'::jsonb,
  'the points come in the same order'
);

select is(
  (select jsonb_agg((signal ->> 'strength')::int) from jsonb_array_elements(pg_temp.radar() -> 'items' -> 0 -> 'signals') as signal),
  '[1, 2]'::jsonb,
  'each signal says how strong it is'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok(
  $$ select public.radar_results('11111111-0000-4000-8000-000000000001', '{SV}', '{angajeaza}', '{}', false, 0, 25) $$,
  '42501', null, 'a member cannot run the list'
);
reset role;

select * from finish();
rollback;
