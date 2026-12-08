begin;
select plan(51);

create function pg_temp.key(n integer) returns uuid language sql immutable as $$
  select ('a1b00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.act_as(n integer) returns void language sql as $$
  select set_config('role', case when n is null then 'postgres' else 'authenticated' end, true),
    set_config('request.jwt.claims', case when n is null then '' else
      json_build_object('sub', pg_temp.key(n), 'role', 'authenticated',
        'app_metadata', '{"provider":"email"}'::jsonb)::text end, true);
$$;

insert into auth.users (id, email, raw_app_meta_data)
select pg_temp.key(n), 'accident-' || n || '@example.test', '{"provider":"email"}'
from generate_series(1, 6) n;
insert into public.organizations (id, name)
values (pg_temp.key(10), 'Rapid Livrări'), (pg_temp.key(11), 'Imobiliara Nord');
insert into public.organization_members (user_id, organization_id, role)
values (pg_temp.key(1), pg_temp.key(10), 'owner'), (pg_temp.key(2), pg_temp.key(10), 'specialist'),
  (pg_temp.key(3), pg_temp.key(11), 'owner');
insert into public.clients (id, organization_id, legal_name, cui, stage)
values (pg_temp.key(20), pg_temp.key(10), 'Rapid Livrări S.R.L.', '1590082', 'client'),
  (pg_temp.key(21), pg_temp.key(10), 'Atelier Nord S.R.L.', '14399840', 'client');
insert into public.employees (id, organization_id, client_id, first_name, last_name, job_title, hired_at)
values (pg_temp.key(30), pg_temp.key(10), pg_temp.key(20), 'Andrei', 'Mihăilescu', 'Curier', '2025-01-01'),
  (pg_temp.key(31), pg_temp.key(10), pg_temp.key(20), 'Ana', 'Dumitrescu', 'Curier', '2025-01-01'),
  (pg_temp.key(32), pg_temp.key(10), pg_temp.key(21), 'Diana', 'Ionescu', 'Curier', '2025-01-01');
insert into public.client_participants (organization_id, client_id, kind, employee_id, user_id, full_name)
values (pg_temp.key(10), pg_temp.key(20), 'employee', pg_temp.key(30), pg_temp.key(4), null),
  (pg_temp.key(10), pg_temp.key(20), 'employee', pg_temp.key(31), pg_temp.key(5), null),
  (pg_temp.key(10), pg_temp.key(20), 'client_administrator', null, pg_temp.key(6), 'Mara Vasile');
insert into public.work_accident_cases
  (id, organization_id, client_id, kind, occurred_at, outside_company_name, outside_address, description, suggested_route, start)
select pg_temp.key(n), pg_temp.key(10), pg_temp.key(20), 'accident', now(), 'Rapid Livrări S.R.L.',
  'Strada Atelierului 10', 'S-a produs o cădere.', 'commission', 'event'
from generate_series(40, 41) n;
insert into public.work_accident_victims (id, organization_id, client_id, case_id, employee_id, consequence)
values (pg_temp.key(50), pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(30), 'unknown'),
  (pg_temp.key(51), pg_temp.key(10), pg_temp.key(20), pg_temp.key(41), pg_temp.key(31), 'unknown');

create function pg_temp.case_version(n integer) returns timestamptz language sql stable as $$
  select updated_at from public.work_accident_cases where id = pg_temp.key(n);
$$;

select pg_temp.act_as(1);
select lives_ok(
  $$ select public.replace_work_accident_commission(pg_temp.key(20), pg_temp.key(40), pg_temp.case_version(40), jsonb_build_array(
     jsonb_build_object('user_id', pg_temp.key(1), 'role', 'chair'),
     jsonb_build_object('name', 'Maria Pop', 'job_title', 'Specialist', 'role', 'member'))) $$,
  'a member can save a commission of fewer than three people');
select is((select array_agg(sort_order order by sort_order) from public.work_accident_commission_members),
  array[0, 1], 'replacement records the input order');
select ok(public.is_work_accident_commission_member(pg_temp.key(40), pg_temp.key(1)),
  'a current organization member on the commission is recognized');
select ok(not public.is_work_accident_commission_member(pg_temp.key(40), pg_temp.key(2)),
  'another member of the organization is outside the commission');
select throws_ok(
  $$ select public.replace_work_accident_commission(pg_temp.key(20), pg_temp.key(40), pg_temp.case_version(40), jsonb_build_array(
     jsonb_build_object('user_id', pg_temp.key(3), 'role', 'member'))) $$,
  '22023', null, 'a user of another organization cannot be appointed');
select throws_ok(
  $$ insert into public.work_accident_commission_members
       (organization_id, client_id, case_id, name, job_title, role, sort_order)
     values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), 'Ana Popa', 'Specialist', 'chair', 2) $$,
  '23505', null, 'the schema prevents a second chair');
select throws_ok(
  $$ select public.replace_work_accident_commission(pg_temp.key(20), pg_temp.key(40),
       pg_temp.case_version(40) - interval '1 second', '[]') $$,
  'WAC05', 'work_accident_changed', 'a stale replacement cannot overwrite the commission');
select is((select count(*) from public.work_accident_commission_members), 2::bigint,
  'failed writes preserve the commission');

insert into public.work_accident_statements (id, organization_id, client_id, case_id, employee_id, victim_id, role)
values (pg_temp.key(60), pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(30), pg_temp.key(50), 'victim'),
  (pg_temp.key(61), pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(31), null, 'witness'),
  (pg_temp.key(62), pg_temp.key(10), pg_temp.key(20), pg_temp.key(41), pg_temp.key(31), null, 'other');
insert into public.work_accident_statements
  (id, organization_id, client_id, case_id, outside_name, outside_employer_name, role, state)
values (pg_temp.key(63), pg_temp.key(10), pg_temp.key(20), pg_temp.key(40),
  'Diana Ionescu', 'Atelier Nord S.R.L.', 'witness', 'on_paper');
select throws_ok(
  $$ insert into public.work_accident_statements (organization_id, client_id, case_id, employee_id, role)
     values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(32), 'witness') $$,
  '23503', null, 'a request cannot be attached to a worker of another client');
select throws_ok(
  $$ insert into public.work_accident_statements
       (organization_id, client_id, case_id, outside_name, outside_employer_name, role)
     values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), 'Mara Vasile', 'Atelier Nord', 'other') $$,
  '23514', null, 'a declarant from outside the client gives a statement on paper');

create function pg_temp.statement_path(n integer, filename text) returns text language sql stable as $$
  select storage_prefix || '/' || filename from public.work_accident_statements where id = pg_temp.key(n);
$$;
select pg_temp.act_as(4);
select is((select array_agg(id) from public.work_accident_statements), array[pg_temp.key(60)],
  'a participant can read only their own statement');
select is((select count(*) from public.work_accident_cases), 0::bigint,
  'that participant still has no direct access to the case');
select lives_ok(
  $$ update public.work_accident_statements set statement_text = 'Am alunecat.',
       parent_one_first_name = 'Tudor', id_document_type = 'ci', id_document_number = '001234'
     where id = pg_temp.key(60) $$,
  'the declarant can edit the requested statement');
select throws_ok(
  $$ update public.work_accident_statements set state = 'signed', signed_at = now() where id = pg_temp.key(60) $$,
  '42501', null, 'the participant cannot sign by updating the row');
select throws_ok(
  $$ update public.work_accident_statements set signed_pdf_path = pg_temp.statement_path(60, 'signed-0a1b2c3d.pdf') $$,
  '42501', null, 'the participant cannot set signing artifacts');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('work-accident-statements', pg_temp.statement_path(60, 'id-photo')) $$,
  '42501', null, 'the ID photo requires the API upload');
select is((select count(*) from storage.objects where bucket_id = 'work-accident-statements'), 0::bigint,
  'the participant cannot read the photo back');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('work-accident-statements', pg_temp.statement_path(60, 'typed-copy-0a1b2c3d.pdf')) $$,
  '42501', null, 'the participant cannot upload a typed copy');

select pg_temp.act_as(null);
insert into storage.objects (bucket_id, name)
values ('work-accident-statements', pg_temp.statement_path(60, 'id-photo'));
select is((select id_photo_path from public.work_accident_statements where id = pg_temp.key(60)),
  pg_temp.statement_path(60, 'id-photo'), 'the first storage write attaches the photo to the statement');
select lives_ok(
  $$ update storage.objects set metadata = '{"revision": 2}'
     where bucket_id = 'work-accident-statements' and name = pg_temp.statement_path(60, 'id-photo') $$,
  'another read can replace the photo in the same storage slot');

select pg_temp.act_as(5);
with changed as (update public.work_accident_statements set statement_text = 'Alt text'
  where id = pg_temp.key(60) returning id)
select is((select count(*) from changed), 0::bigint, 'another worker cannot edit the first worker’s draft');
select pg_temp.act_as(6);
select is((select count(*) from public.work_accident_statements), 0::bigint,
  'a client administrator without a worker record has no access to statements');
select pg_temp.act_as(3);
select is((select count(*) from public.work_accident_statements), 0::bigint, 'another organization cannot see statements');
select is((select count(*) from public.work_accident_commission_members), 0::bigint,
  'another organization cannot see the commission');
select pg_temp.act_as(2);
select is((select count(*) from public.work_accident_statements), 4::bigint, 'a specialist can see the client statements');
select is((select count(*) from storage.objects where bucket_id = 'work-accident-statements'), 0::bigint,
  'a specialist outside the commission cannot read an ID photo');

select pg_temp.act_as(1);
select is((select count(*) from storage.objects where bucket_id = 'work-accident-statements'), 1::bigint,
  'an organization member on the commission can read the photo');
select pg_temp.act_as(2);
select throws_ok(
  $$ update public.work_accident_statements set state = 'signed', signed_at = now(),
       signed_pdf_path = pg_temp.statement_path(60, 'signed-0a1b2c3d.pdf') where id = pg_temp.key(60) $$,
  'WAS01', null, 'a specialist cannot advance a requested statement without signature evidence');
select pg_temp.act_as(1);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('work-accident-statements', pg_temp.statement_path(60, 'signed-0a1b2c3d.pdf')) $$,
  '42501', null, 'a member cannot upload an electronic statement');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('work-accident-statements', pg_temp.statement_path(60, 'signature-evidence')) $$,
  '42501', null, 'a member cannot upload electronic signature evidence');
select pg_temp.act_as(null);
insert into storage.objects (bucket_id, name)
values ('work-accident-statements', pg_temp.statement_path(60, 'signed-0a1b2c3d.pdf'));
set constraints all immediate;
alter table public.work_accident_statements disable trigger protect_statement;
update public.work_accident_statements set state = 'signed', signed_at = now(),
  signed_pdf_path = pg_temp.statement_path(60, 'signed-0a1b2c3d.pdf') where id = pg_temp.key(60);
alter table public.work_accident_statements enable trigger protect_statement;
select throws_ok(
  $$ update storage.objects set metadata = '{"revision": 3}'
     where bucket_id = 'work-accident-statements' and name = pg_temp.statement_path(60, 'id-photo') $$,
  'WAS01', 'statement_not_awaiting', 'a replacement cannot change the photo of a signed statement');

select pg_temp.act_as(4);
with changed as (update public.work_accident_statements set statement_text = 'Alt text' returning id)
select is((select count(*) from changed), 0::bigint, 'a participant cannot update a signed statement');
select is((select count(*) from storage.objects where bucket_id = 'work-accident-statements'), 0::bigint,
  'the signed PDF appears to the participant only once filed');
select pg_temp.act_as(2);
select throws_ok(
  $$ update public.work_accident_statements set statement_text = 'Alt text' where id = pg_temp.key(60) $$,
  'WAS01', null, 'an organization member cannot rewrite a signed statement');
select throws_ok(
  $$ update public.work_accident_statements set state = 'in_dossier', filed_at = now(), filed_by = pg_temp.key(2)
     where id = pg_temp.key(60) $$,
  'WAS01', null, 'filing requires an organization member on the commission');
select throws_ok(
  $$ delete from public.work_accident_statements where id = pg_temp.key(60) $$,
  'WAS01', null, 'an organization member cannot delete a signed statement on its own');

select pg_temp.act_as(1);
select throws_ok(
  $$ update public.work_accident_statements set state = 'in_dossier', filed_at = now(), filed_by = pg_temp.key(1),
       id_document_number = '009999' where id = pg_temp.key(60) $$,
  'WAS01', null, 'filing cannot alter the signed identity block');
select throws_ok(
  $$ update public.work_accident_statements set state = 'in_dossier', filed_at = now(), filed_by = pg_temp.key(1),
       typed_copy_path = pg_temp.statement_path(60, 'typed-copy-0a1b2c3d.pdf') where id = pg_temp.key(60) $$,
  'WAS01', null, 'a commission member cannot file the statement without signature evidence');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('work-accident-statements', pg_temp.statement_path(60, 'typed-copy-0a1b2c3d.pdf')) $$,
  '42501', null, 'a commission member cannot upload a certified copy directly');
select set_config('test.source_state', public.work_accident_dossier_source_state(pg_temp.key(40)), true);
select pg_temp.act_as(null);
alter table public.work_accident_statements disable trigger protect_statement;
update public.work_accident_statements set state = 'in_dossier', filed_at = now(), filed_by = pg_temp.key(1),
  typed_copy_path = pg_temp.statement_path(60, 'typed-copy-0a1b2c3d.pdf') where id = pg_temp.key(60);
alter table public.work_accident_statements enable trigger protect_statement;
select pg_temp.act_as(1);
select isnt(public.work_accident_dossier_source_state(pg_temp.key(40)), current_setting('test.source_state'),
  'filing a statement makes a generated dossier stale');
select set_config('test.source_state', public.work_accident_dossier_source_state(pg_temp.key(40)), true);
select pg_temp.act_as(null);
update public.employees set last_name = 'Mihăilă' where id = pg_temp.key(30);
select pg_temp.act_as(1);
select isnt(public.work_accident_dossier_source_state(pg_temp.key(40)), current_setting('test.source_state'),
  'renaming the declarant of a filed statement makes a generated dossier stale');
select pg_temp.act_as(4);
select is((select array_agg(storage.filename(name)) from storage.objects where bucket_id = 'work-accident-statements'),
  array['signed-0a1b2c3d.pdf'], 'the participant can get their filed PDF without access to the ID photo');

select pg_temp.act_as(1);
select lives_ok(
  $$ update public.work_accident_statements set state = 'voided', voided_at = now(), voided_by = pg_temp.key(1),
       void_reason = 'Corectare' where id = pg_temp.key(60) $$,
  'a filed statement can be voided with its actor and reason');
select throws_ok(
  $$ update public.work_accident_statements set void_reason = 'Alt motiv' where id = pg_temp.key(60) $$,
  'WAS01', null, 'the void record cannot be rewritten');
update public.work_accident_cases set ending = 'not_work_accident', closed_at = now() where id = pg_temp.key(40);
select lives_ok(
  $$ update public.work_accident_statements set id_photo_path = null, id_photo_deleted_at = now()
     where id = pg_temp.key(60) $$,
  'ID photo deletion can be recorded after the case closes');
select throws_ok(
  $$ update public.work_accident_statements set id_photo_deleted_at = null where id = pg_temp.key(60) $$,
  'WAC01', null, 'the photo deletion cannot be erased after closure');

update public.clients set archived_at = now() where id = pg_temp.key(20);
select throws_ok(
  $$ update public.work_accident_statements set statement_text = 'Alt text' where id = pg_temp.key(62) $$,
  'CLA01', null, 'an archived client freezes its statements');
select throws_ok(
  $$ select public.replace_work_accident_commission(pg_temp.key(20), pg_temp.key(41), pg_temp.case_version(41), '[]') $$,
  'CLA01', null, 'an archived client freezes commission replacement even for an empty list');
select pg_temp.act_as(5);
select throws_ok(
  $$ update public.work_accident_statements set statement_text = 'Alt text' where id = pg_temp.key(62) $$,
  'CLA01', null, 'an archived client also freezes a participant’s draft');

select pg_temp.act_as(null);
update public.client_participants set revoked_at = now() where user_id = pg_temp.key(4);
select ok(exists (
  select 1 from audit.events where table_name = 'work_accident_statements'
    and row_id = pg_temp.key(60) and changed_columns @> array['statement_text'] and details is null
), 'the audit records the changed fields without personal values');
select pg_temp.act_as(4);
select is((select count(*) from public.work_accident_statements), 0::bigint,
  'revocation removes access to the previous participant’s statement');

select * from finish();
rollback;
