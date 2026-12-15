begin;
set local time zone 'Europe/Bucharest';
select plan(85);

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

insert into public.radar_organizations (cui, name, county_code, locality, lat, lon, position_precision, phone, phone_source, email, email_source) values
  ('14399840', 'Ștefănescu Construct S.R.L.', 'SV', 'Suceava', 47.6514, 26.2556, 'exact', '0230 111 111', 'anaf', null, null),
  ('18547290', 'Alfa Logistic S.R.L.', 'SV', 'Vatra Dornei', 47.3461, 25.3594, 'locality', null, null, 'office@alfa.example', 'overture'),
  ('22', 'Beta Brutărie S.R.L.', 'SV', 'Suceava', null, null, null, '0230 222 222', 'overture', null, null),
  ('33', 'Gama Expirată S.R.L.', 'SV', 'Suceava', 47.65, 26.25, 'exact', '0230 333 333', 'overture', null, null),
  ('44', 'Delta Botoșani S.R.L.', 'BT', 'Botoșani', 47.74, 26.66, 'exact', '0231 444 444', 'overture', null, null),
  ('55', 'Epsilon Ignorată S.R.L.', 'SV', 'Suceava', 47.65, 26.25, 'exact', '0230 555 555', 'overture', null, null),
  ('66', 'Zeta Arhivată S.R.L.', 'SV', 'Suceava', 47.65, 26.25, 'exact', '0230 666 666', 'overture', null, null),
  ('77', 'Eta Fără Contact S.R.L.', 'SV', 'Suceava', 47.65, 26.25, 'exact', null, null, null, null),
  ('88', 'Theta Stabilă S.R.L.', 'SV', 'Suceava', 47.65, 26.25, 'exact', '0230 888 888', 'overture', null, null),
  ('99', 'Iota Timiș S.R.L.', 'TM', 'Timișoara', 45.7537, 21.2257, 'locality', '0256 999 999', 'anaf', null, null),
  ('111', 'Kappa Cluj S.R.L.', 'CJ', 'Cluj-Napoca', 46.7712, 23.6236, 'locality', '0264 111 111', 'anaf', null, null),
  ('121', 'Lambda București S.R.L.', 'B', 'București', 44.4268, 26.1025, 'locality', '021 121 121', 'anaf', null, null);

insert into public.radar_localities (county_code, name, name_key, lat, lon) values
  ('SV', 'Suceava', 'suceava', 47.6514, 26.2556);

insert into public.radar_signals (cui, kind, happened_on, expires_on, facts, source, source_ref, first_seen_at, strength) values
  ('14399840', 'angajeaza', current_date - 1, current_date + 30, '{"workCountyCode": "SV", "workLocality": "Suceava"}', 'anofm', 't1', now() - interval '1 hour', 2),
  ('14399840', 'crestere', current_date - 100, current_date + 265, '{}', 'mf', 't2', now() - interval '30 days', 1),
  ('18547290', 'firma_noua', current_date - 1, current_date + 364, '{}', 'onrc', 't3', now() - interval '2 days', 1),
  ('22', 'crestere', current_date - 5, current_date + 360, '{}', 'mf', 't4', now() - interval '5 days', 2),
  ('33', 'angajeaza', current_date - 40, current_date - 2, '{}', 'anofm', 't5', now() - interval '40 days', 2),
  ('44', 'angajeaza', current_date, current_date + 30, '{}', 'anofm', 't6', now(), 2),
  ('55', 'angajeaza', current_date, current_date + 30, '{}', 'anofm', 't7', now(), 2),
  ('66', 'achizitie', current_date - 3, current_date + 362, '{}', 'seap', 't8', now(), 1),
  ('77', 'firma_noua', current_date, current_date + 364, '{}', 'onrc', 't12', now(), 2),
  ('88', 'angajeaza', current_date, current_date + 30, '{"workCountyCode": "SV", "workLocality": "Suceava"}', 'anofm', 't13', now(), 1),
  ('88', 'crestere', current_date, current_date + 364, '{}', 'mf', 't14', now(), 1),
  ('99', 'angajeaza', current_date - 2, current_date + 30, '{"workCountyCode": "SV", "workLocality": "Rădăuți"}', 'anofm', 't15', now(), 2),
  ('111', 'angajeaza', current_date - 4, current_date + 30, '{"workCountyCode": "SV", "workLocality": "Rădăuți"}', 'anofm', 't16', now(), 2),
  ('111', 'angajeaza', current_date - 6, current_date + 30, '{"workCountyCode": "SV", "workLocality": "Suceava"}', 'anofm', 't17', now(), 2),
  ('121', 'angajeaza', current_date - 1, current_date + 30, '{"workCountyCode": "IF", "workLocality": "Voluntari"}', 'anofm', 't18', now(), 2);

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
  p_office_lon double precision default 26.2556,
  p_county_codes text[] default '{SV}'
)
returns jsonb language sql as $$
  select public.radar_results(
    '11111111-0000-4000-8000-000000000001', p_county_codes, p_kinds, p_terms, p_dismissed, p_offset, p_limit, p_office_lat, p_office_lon, p_max_km
  );
$$;

create or replace function pg_temp.cuis(p_result jsonb)
returns text[] language sql as $$
  select coalesce(array_agg(item.value ->> 'cui' order by item.ordinality), '{}') from jsonb_array_elements(p_result -> 'items') with ordinality as item (value, ordinality);
$$;

create or replace function pg_temp.item(p_result jsonb, p_cui text)
returns jsonb language sql as $$
  select item from jsonb_array_elements(p_result -> 'items') as item where item ->> 'cui' = p_cui;
$$;

create or replace function pg_temp.kinds(p_item jsonb)
returns jsonb language sql as $$
  select jsonb_agg(signal ->> 'kind') from jsonb_array_elements(p_item -> 'signals') as signal;
$$;

select is(
  pg_temp.cuis(pg_temp.radar()),
  array['18547290', '111', '99', '22', '66', '14399840', '77'],
  'contactable prospects first, led by new firms, then existing offers, then registrations without contacts'
);

select is((pg_temp.radar() ->> 'total')::int, 7, 'with their total');

select ok(
  not pg_temp.cuis(pg_temp.radar(p_kinds => '{achizitie,crestere,angajeaza}')) @> array['77'],
  'turning off new firms hides contactless registrations'
);

select ok(
  not pg_temp.cuis(pg_temp.radar()) @> array['88']
    and not (select bool_or(point ->> 'cui' = '88') from jsonb_array_elements(pg_temp.radar() -> 'points') as point),
  'nor one with only an ordinary job offer and an ordinary growth, in the list or on the map'
);

select is(
  pg_temp.cuis(pg_temp.radar(p_kinds => '{crestere}')),
  array['22'],
  'only the kinds asked for count, and an ordinary growth does not'
);

select is(
  pg_temp.kinds(pg_temp.item(pg_temp.radar(), '14399840')),
  '["angajeaza"]'::jsonb,
  'an organisation carries only its listed signals, not an ordinary one'
);

select is(
  pg_temp.kinds(pg_temp.item(pg_temp.radar(p_kinds => '{angajeaza}'), '14399840')),
  '["angajeaza"]'::jsonb,
  'of the kinds asked for only'
);

select is(pg_temp.cuis(pg_temp.radar(p_dismissed => true)), array['55'], 'the ignored ones, when asked for');

select is(
  pg_temp.item(pg_temp.radar(), '14399840') -> 'existing',
  '{"client_id": "c1c1c1c1-0000-4000-8000-000000000001", "stage": "lead"}'::jsonb,
  'an organisation that is already an offer says so'
);

select is(
  pg_temp.item(pg_temp.radar(), '66') -> 'existing',
  'null'::jsonb,
  'an archived client does not count'
);

select is(
  pg_temp.cuis(pg_temp.radar(p_max_km => 10)),
  array['111', '66', '14399840', '77'],
  'a distance leaves out the farther ones and those without a position'
);

select ok(
  (pg_temp.item(pg_temp.radar(), '18547290') ->> 'distance_km')::float between 70 and 80,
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
  array['111', '99'],
  'a page of them'
);

select is(
  (select jsonb_agg(point ->> 'cui') from jsonb_array_elements(pg_temp.radar(p_offset => 1, p_limit => 2) -> 'points') as point),
  '["18547290", "111", "99", "66", "14399840", "77"]'::jsonb,
  'and a point for every one with a position, not only the page'
);

select is(
  (select jsonb_build_object('locality', i ->> 'locality', 'lat', i -> 'lat', 'precision', i ->> 'position_precision', 'county', i ->> 'county_code')
   from pg_temp.item(pg_temp.radar(), '99') as i),
  '{"locality": "Rădăuți", "lat": 47.8445, "precision": "locality", "county": "TM"}'::jsonb,
  'a firm seated elsewhere and hiring in the zone sits at the work locality''s centre, and keeps its seat''s county'
);

select ok(
  (pg_temp.item(pg_temp.radar(), '99') ->> 'distance_km')::float between 25 and 40,
  'with the distance from the office to the work site'
);

select is(
  (select point from jsonb_array_elements(pg_temp.radar() -> 'points') as point where point ->> 'cui' = '99'),
  '{"cui": "99", "lat": 47.8445, "lon": 25.9187, "precision": "locality", "kind": "angajeaza"}'::jsonb,
  'and is drawn there'
);

select is(
  pg_temp.cuis(pg_temp.radar(p_county_codes => '{TM}')),
  '{}'::text[],
  'a job offer in another county does not list the firm in its seat''s zone'
);

select is(
  (select jsonb_build_object('locality', i ->> 'locality', 'distance', round((i ->> 'distance_km')::numeric)) from pg_temp.item(pg_temp.radar(), '111') as i),
  '{"locality": "Suceava", "distance": 0}'::jsonb,
  'of several work sites in the zone, the one nearest the office'
);

select is(
  pg_temp.item(pg_temp.radar(), '111') -> 'signals' -> 0 -> 'facts' ->> 'workLocality',
  'Suceava',
  'leads the row'
);

select is(
  pg_temp.cuis(pg_temp.radar(p_county_codes => '{IF}')) || pg_temp.cuis(pg_temp.radar(p_county_codes => '{B}')),
  array['121', '121'],
  'a București firm hiring in Ilfov is in an Ilfov zone and, București and Ilfov being one area, in a București zone'
);

select is(
  (select jsonb_build_object('cuis', to_jsonb(pg_temp.cuis(r)), 'total', r -> 'total', 'signals', jsonb_array_length(pg_temp.item(r, '121') -> 'signals'))
   from pg_temp.radar(p_county_codes => '{B,IF}') as r),
  '{"cuis": ["121"], "total": 1, "signals": 1}'::jsonb,
  'and once, with its offer once, in a zone of both'
);

insert into public.radar_organizations (cui, name, county_code, locality, phone, phone_source) values
  ('131', 'Mu Fără Localitate S.R.L.', 'CJ', 'Cluj-Napoca', '0264 131 131', 'anaf');
insert into public.radar_signals (cui, kind, happened_on, expires_on, facts, source, source_ref, strength) values
  ('131', 'angajeaza', current_date - 1, current_date + 30, '{"workCountyCode": "SV"}', 'anofm', 't20', 2);

select ok(
  not pg_temp.cuis(pg_temp.radar(p_county_codes => '{SV,CJ}')) @> array['131'],
  'an offer in another county without a work locality has no place, and lists the firm to no zone'
);

insert into public.radar_signals (cui, kind, happened_on, expires_on, facts, source, source_ref) values
  ('99', 'firma_noua', current_date - 30, current_date + 330, '{}', 'onrc', 't19');

select is(
  (select jsonb_build_object('locality', i ->> 'locality', 'kinds', pg_temp.kinds(i))
   from pg_temp.item(pg_temp.radar(p_county_codes => '{TM}', p_office_lat => null, p_office_lon => null), '99') as i),
  '{"locality": "Timișoara", "kinds": ["firma_noua"]}'::jsonb,
  'another listed signal brings the firm into its seat''s zone, at the seat, without the offer elsewhere'
);

select is(
  pg_temp.kinds(pg_temp.item(pg_temp.radar(), '99')),
  '["angajeaza"]'::jsonb,
  'and the work county''s zone sees the offer only'
);

insert into public.radar_signals (cui, kind, happened_on, expires_on, facts, source, source_ref, strength) values
  ('66', 'angajeaza', current_date - 50, current_date + 10, '{}', 'anofm', 't9', 2),
  ('22', 'angajeaza', current_date - 2, current_date - 1, '{}', 'anofm', 't10', 2),
  ('22', 'firma_noua', current_date - 60, current_date + 300, '{}', 'onrc', 't11', 2);

select is(
  pg_temp.cuis(pg_temp.radar(p_county_codes => '{SV}', p_kinds => '{angajeaza,firma_noua,achizitie}')),
  array['18547290', '22', '111', '66', '99', '14399840', '77'],
  'known distances first among new firms, then nearby job offers before distant ones'
);

select is(
  pg_temp.cuis(pg_temp.radar(p_kinds => '{firma_noua,achizitie}')),
  array['18547290', '22', '66', '77'],
  'an expired strong signal, or one of a kind not asked for, does not lift it'
);

select is(
  (select jsonb_agg(point ->> 'cui') from jsonb_array_elements(pg_temp.radar(p_kinds => '{firma_noua,achizitie}', p_limit => 1) -> 'points') as point),
  '["18547290", "66", "77"]'::jsonb,
  'the points come in the same order'
);

select is(
  (select jsonb_agg((signal ->> 'strength')::int) from jsonb_array_elements(pg_temp.item(pg_temp.radar(), '66') -> 'signals') as signal),
  '[2, 1]'::jsonb,
  'each signal says how strong it is, the strongest first'
);

insert into public.radar_organizations (cui, name, county_code, locality, lat, lon, position_precision, phone, phone_source) values
  ('141', 'Nu Aproape S.R.L.', 'SV', 'Suceava', 47.6514, 26.2556, 'exact', '0230 141 141', 'anaf');
insert into public.radar_localities (county_code, name, name_key, lat, lon) values
  ('BT', 'Botoșani', 'botosani', 47.74, 26.66);
insert into public.radar_signals (cui, kind, happened_on, expires_on, facts, source, source_ref, strength) values
  ('141', 'achizitie', current_date - 3, current_date + 360, '{}', 'seap', 't21', 1),
  ('141', 'angajeaza', current_date - 1, current_date + 30, '{"workCountyCode": "BT", "workLocality": "Botoșani"}', 'anofm', 't22', 2);

select is(
  pg_temp.item(pg_temp.radar(p_county_codes => '{SV,BT}', p_max_km => 10), '141') ->> 'locality',
  'Suceava',
  'a strong site beyond the distance asked does not hide a signal within it'
);

select is(
  pg_temp.kinds(pg_temp.item(pg_temp.radar(p_county_codes => '{SV,BT}', p_max_km => 10), '141')),
  '["achizitie"]'::jsonb,
  'a job outside the radius does not promote or describe the nearby seat'
);

insert into public.radar_signals (cui, kind, happened_on, expires_on, facts, source, source_ref, strength) values
  ('66', 'firma_noua', current_date - 90, current_date + 1, '{}', 'onrc', 't23', 1),
  ('33', 'firma_noua', current_date - 91, current_date + 1, '{}', 'onrc', 't24', 1),
  ('88', 'firma_noua', current_date + 1, current_date + 91, '{}', 'onrc', 't25', 1),
  ('77', 'angajeaza', current_date, current_date + 30, '{}', 'anofm', 't26', 2);

select is(
  pg_temp.cuis(pg_temp.radar(p_kinds => '{firma_noua}')),
  array['66', '18547290', '22', '77'],
  'a nearby firm at 90 days comes before a distant one, with future and older registrations excluded'
);
select is(
  pg_temp.cuis(pg_temp.radar(p_kinds => '{firma_noua}', p_office_lat => null, p_office_lon => null)),
  array['18547290', '22', '66', '77'],
  'without an office, registration date decides among contactable firms'
);
select is(
  pg_temp.kinds(pg_temp.item(pg_temp.radar(), '66')),
  '["firma_noua", "angajeaza", "achizitie"]'::jsonb,
  'a registration leads its row even with a newer job and purchase'
);
select is(
  pg_temp.radar() -> 'points' -> 0 ->> 'kind', 'firma_noua',
  'the map uses the same primary signal as the list'
);
select is(
  pg_temp.kinds(pg_temp.item(pg_temp.radar(), '77')), '["firma_noua"]'::jsonb,
  'a contactless firm cannot bring its hiring signals into the list'
);
update public.radar_signals set happened_on = current_date - 91 where cui = '77' and kind = 'firma_noua';
select ok(
  not pg_temp.cuis(pg_temp.radar()) @> array['77'],
  'a strong job without a contact is still excluded after the registration ages out'
);
select ok(
  not exists (select 1 from jsonb_array_elements(pg_temp.radar() -> 'points') p where p ->> 'cui' = '77'),
  'the map drops the same contactless job'
);

update public.radar_signals set facts = facts || '{"employees": 1}'::jsonb where source_ref = 't15';
select is(
  pg_temp.radar(p_kinds => '{angajeaza}') -> 'items' -> 0 ->> 'cui', '99',
  'a confirmed small employer hiring ranks ahead of an unconfirmed site closer to the office'
);

update public.radar_organizations set phone_source = 'anaf' where cui = '66';
update public.radar_organizations set phone = '+40 230 666 666', phone_source = 'anaf' where cui = '44';
insert into public.radar_signals (cui, kind, happened_on, expires_on, facts, source, source_ref) values
  ('44', 'firma_noua', current_date - 2, current_date + 88, '{}', 'onrc', 't27'),
  ('66', 'firma_noua', current_date - 90, current_date + 1, '{}', 'onrc', 't28');

select is(
  pg_temp.item(pg_temp.radar(p_terms => '{zeta}'), '66') ->> 'phone_shared', 'true',
  'a shared ANAF number is recognised across counties, search filters and phone formats'
);
select is(
  pg_temp.cuis(pg_temp.radar(p_kinds => '{firma_noua}')),
  array['18547290', '22', '66'],
  'a shared landline alone comes after more specific contacts among new firms'
);
update public.radar_organizations set email = 'office@zeta.example', email_source = 'overture' where cui = '66';
select is(
  pg_temp.cuis(pg_temp.radar(p_kinds => '{firma_noua}')),
  array['66', '18547290', '22'],
  'a shared phone does not lower priority when an email is also available'
);
update public.radar_signals set happened_on = current_date - 91 where cui = '44' and kind = 'firma_noua';
select is(
  pg_temp.item(pg_temp.radar(), '66') ->> 'phone_shared', 'true',
  'an older employer with a live job still counts across county boundaries'
);
update public.radar_organizations set phone = '+40721000000' where cui = '66';
update public.radar_organizations set phone = '0721 000 000', phone_source = 'overture' where cui = '44';
select is(
  pg_temp.item(pg_temp.radar(p_kinds => '{firma_noua}'), '66') ->> 'phone_shared', 'true',
  'an ANAF mobile matches the same Romanian number in a business listing, independent of filters'
);
select is(
  pg_temp.item(pg_temp.radar(p_county_codes => '{BT}'), '44') ->> 'phone_shared', 'true',
  'the shared mobile warning applies to both organisations'
);
update public.radar_organizations set phone = '+39 721 000 000' where cui = '44';
select is(
  pg_temp.item(pg_temp.radar(), '66') ->> 'phone_shared', 'false',
  'an international number ending in the same nine digits is distinct'
);
update public.radar_organizations set phone = '0040 721 000 000' where cui = '44';
update public.radar_signals set strength = 1 where cui = '44' and kind = 'angajeaza';
select is(
  pg_temp.item(pg_temp.radar(), '66') ->> 'phone_shared', 'false',
  'weak jobs, old registrations and multiple signals from one CUI do not count as another firm'
);
update public.radar_signals set strength = 2, expires_on = current_date - 1 where cui = '44' and kind = 'angajeaza';
select is(
  pg_temp.item(pg_temp.radar(), '66') ->> 'phone_shared', 'false',
  'an expired job does not count towards a shared number'
);
select is(
  pg_temp.item(pg_temp.radar(), '18547290') ->> 'phone_shared', 'false',
  'a firm without a phone never has a shared number'
);

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok(
  $$ select public.radar_results('11111111-0000-4000-8000-000000000001', '{SV}', '{angajeaza}', '{}', false, 0, 25) $$,
  '42501', null, 'a member cannot run the list'
);
reset role;

select * from finish();
rollback;
