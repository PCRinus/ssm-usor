begin;
select plan(21);

insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'author@test', now(), '{"provider":"email"}'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'other@test', now(), '{"provider":"email"}');
insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Org A'),
  ('22222222-0000-4000-8000-000000000002', 'Org B');
insert into public.organization_members (user_id, organization_id, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'specialist'),
  ('bbbbbbbb-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000002', 'owner');
insert into public.clients (id, organization_id, legal_name, cui, stage) values
  ('c1c1c1c1-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Atelier', '1590082', 'client'),
  ('c1c1c1c1-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'Hotel', '22', 'client');
insert into public.client_workplaces (id, organization_id, client_id, name, kind) values
  ('a0a0a0a0-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Atelier', 'fixed_space'),
  ('a0a0a0a0-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001', 'Șantier', 'mobile_site');

create function pg_temp.poster(n integer) returns text language sql as $$
  select '11111111-0000-4000-8000-000000000001/c1c1c1c1-0000-4000-8000-000000000001/evacuation-plans/'
    || 'a0a0a0a0-0000-4000-8000-000000000001/e0e0e0e0-0000-4000-8000-000000000001/'
    || 'f0f0f0f0-0000-4000-8000-00000000000' || n || '.pdf';
$$;
create function pg_temp.draw(path text, client uuid default 'c1c1c1c1-0000-4000-8000-000000000001')
returns void language sql as $$
  insert into public.client_evacuation_plans (id, organization_id, client_id, workplace_id, scene, pdf_path)
  values ('e0e0e0e0-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', client,
    'a0a0a0a0-0000-4000-8000-000000000001',
    '{"version":1,"meta":{"levelTitle":"Parter","paperFormat":"A4"},"postingPoints":[]}', path);
$$;
create function pg_temp.act_as(user_id text) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'app_metadata', '{"provider":"email"}'::jsonb)::text, true);
$$;

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select set_config('storage.allow_delete_query', 'true', true);

select throws_ok($$ select pg_temp.draw(pg_temp.poster(1)) $$, 'EVP02', null, 'a scene must have its uploaded PDF');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('documents',
  replace(pg_temp.poster(1), 'a0a0a0a0-0000-4000-8000-000000000001', 'a0a0a0a0-0000-4000-8000-000000000002')) $$,
  '42501', null, 'mobile sites cannot receive posters');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('documents', pg_temp.poster(1) || '/../x.pdf') $$,
  '42501', null, 'a poster cannot escape its folder');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('documents', pg_temp.poster(1)), ('documents', pg_temp.poster(2)) $$,
  'a member uploads fresh PDFs');
select throws_ok($$ select pg_temp.draw(pg_temp.poster(1), 'c1c1c1c1-0000-4000-8000-000000000002') $$,
  'EVP01', null, 'a workplace and client must match');
select lives_ok($$ select pg_temp.draw(pg_temp.poster(1)) $$, 'a specialist creates a plan');
select throws_ok($$ select pg_temp.draw(pg_temp.poster(2)) $$, '23505', null, 'a second create cannot replace it');
select throws_ok($$ update public.client_evacuation_plans set version = 5 $$, '42501', null, 'a member cannot set a version');
select throws_ok($$ update public.client_evacuation_plans set scene = '{}' $$, 'EVP02', null, 'each save needs fresh bytes');
select is_empty($$ delete from storage.objects where name = pg_temp.poster(1) returning name $$, 'the current PDF survives cleanup');
select lives_ok($$ update public.client_evacuation_plans set pdf_path = pg_temp.poster(2),
  scene = '{"version":1,"meta":{"levelTitle":"Etaj","paperFormat":"A3"},"postingPoints":[{}]}' where version = 1 $$,
  'the new scene and PDF replace the first pair');
select results_eq($$ select version, level_title, paper_format, posting_points, pdf_path from public.client_evacuation_plans $$,
  $$ values (2, 'Etaj', 'A3', 1, pg_temp.poster(2)) $$, 'summary and version follow the committed scene');
select is_empty($$ delete from public.client_evacuation_plans where version = 1 returning id $$, 'a stale delete misses');
select results_eq($$ delete from storage.objects where name = pg_temp.poster(1) returning name $$,
  $$ select pg_temp.poster(1) $$, 'the old PDF can be removed');

select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000002');
select is_empty($$ select * from public.client_evacuation_plans $$, 'other organizations cannot read plans');
select is_empty($$ select * from storage.objects where name = pg_temp.poster(2) $$, 'nor read their files');
select is_empty($$ delete from public.client_evacuation_plans returning id $$, 'nor delete plans');

select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
update public.client_workplaces set archived_at = now() where name = 'Atelier';
select throws_ok($$ delete from public.client_evacuation_plans $$, 'EVP01', null, 'archived workplaces keep their plans');
reset role;
select set_config('request.jwt.claims', '', true);
update public.client_workplaces set archived_at = null where name = 'Atelier';
update public.clients set archived_at = now() where legal_name = 'Atelier';
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok($$ update public.client_evacuation_plans set scene = '{}' $$, 'EVP01', null, 'an archived client is read-only');
select results_eq($$ select p.version from public.client_evacuation_plans p join storage.objects o on o.name = p.pdf_path $$,
  $$ values (2) $$, 'the plan and PDF are still readable');

reset role;
select set_config('request.jwt.claims', '', true);
select results_eq($$ select unnest(paths) from public.delete_archived_client('11111111-0000-4000-8000-000000000001', 'c1c1c1c1-0000-4000-8000-000000000001') $$,
  $$ select pg_temp.poster(2) $$, 'permanent deletion also collects the final PDF');

select * from finish();
rollback;
