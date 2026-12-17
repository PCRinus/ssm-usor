begin;
select plan(6);

create function pg_temp.key(n integer) returns uuid language sql immutable as $$
  select ('a1d00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.act_as(n integer) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', pg_temp.key(n), 'role', 'authenticated',
      'app_metadata', '{"provider":"email"}'::jsonb)::text, true);
$$;
create function pg_temp.declaration(n integer, case_n integer, state text default 'requested')
returns void language sql as $$
  insert into public.work_accident_statements (id, organization_id, client_id, case_id, employee_id, role, state)
  values (pg_temp.key(n), pg_temp.key(10), pg_temp.key(20), pg_temp.key(case_n), pg_temp.key(30),
    'medical_declaration', state::public.work_accident_statement_state);
$$;

insert into auth.users (id, email, raw_app_meta_data) values
  (pg_temp.key(1), 'medical-declaration-1@example.test', '{"provider":"email"}');
insert into public.organizations (id, name) values (pg_temp.key(10), 'Siguranța Muncii Consult');
insert into public.organization_members (user_id, organization_id, role)
values (pg_temp.key(1), pg_temp.key(10), 'owner');
insert into public.clients (id, organization_id, legal_name, cui, stage)
values (pg_temp.key(20), pg_temp.key(10), 'Rapid Livrări S.R.L.', '1590082', 'client');
insert into public.employees (id, organization_id, client_id, first_name, last_name, job_title, hired_at)
values (pg_temp.key(30), pg_temp.key(10), pg_temp.key(20), 'Andrei', 'Mihăilescu', 'Șofer', '2023-03-15');
insert into public.work_accident_cases
  (id, organization_id, client_id, kind, occurred_at, outside_company_name, outside_address, description, suggested_route, start)
values
  (pg_temp.key(40), pg_temp.key(10), pg_temp.key(20), 'accident', now() - interval '3 days',
    'Imobiliara Nord S.R.L.', 'Cluj-Napoca', 'A prezentat un certificat medical.', 'commission', 'medical_certificate'),
  (pg_temp.key(41), pg_temp.key(10), pg_temp.key(20), 'accident', now() - interval '3 days',
    'Imobiliara Nord S.R.L.', 'Cluj-Napoca', 'A căzut de pe scară.', 'commission', 'event');
insert into public.work_accident_victims (id, organization_id, client_id, case_id, employee_id, consequence)
values (pg_temp.key(50), pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(30), 'unknown'),
  (pg_temp.key(51), pg_temp.key(10), pg_temp.key(20), pg_temp.key(41), pg_temp.key(30), 'unknown');
insert into public.work_accident_commission_members (organization_id, client_id, case_id, user_id, role, sort_order)
values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(1), 'chair', 0);

select pg_temp.act_as(1);
select throws_ok($$ select pg_temp.declaration(60, 41) $$, 'WAS07', null,
  'a declaration is asked only on a case started from a medical certificate');
select lives_ok($$ select pg_temp.declaration(61, 40) $$, 'a certificate case asks for its declaration');
select throws_ok($$ select pg_temp.declaration(62, 40, 'on_paper') $$, '23505', null,
  'a case holds one live declaration');
reset role;
select throws_ok($$
  insert into storage.objects (bucket_id, name)
  select 'work-accident-statements', storage_prefix || '/id-photo'
  from public.work_accident_statements where id = pg_temp.key(61) $$,
  'WAS01', 'statement_not_awaiting', 'a declaration cannot keep an ID photo');
select pg_temp.act_as(1);
update public.work_accident_statements
set state = 'voided', voided_at = now(), voided_by = pg_temp.key(1), void_reason = 'Cerută din greșeală.'
where id = pg_temp.key(61);
select lives_ok($$ select pg_temp.declaration(62, 40, 'on_paper') $$,
  'a voided declaration makes room for another');
reset role;
insert into storage.objects (bucket_id, name, metadata)
select 'work-accident-statements', storage_prefix || '/paper-original-0123456789abcdef0123456789abcdef',
  '{"size":8,"mimetype":"application/pdf"}'::jsonb from public.work_accident_statements where id = pg_temp.key(62);
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true),
  set_config('request.headers', json_build_object('x-audit-actor', pg_temp.key(1))::text, true);
select public.publish_statement_paper_original(s.organization_id, s.client_id, s.case_id, s.id,
  pg_temp.key(1), o.id, o.name, repeat('a',64), 8, 'application/pdf')
from public.work_accident_statements s join storage.objects o
  on o.name = s.storage_prefix || '/paper-original-0123456789abcdef0123456789abcdef'
where s.id = pg_temp.key(62);
reset role;
select set_config('request.jwt.claims', '', true);
insert into public.signing_sessions (id, account_id, channel, address, code_hash, place, participant_id, verified_at)
values (pg_temp.key(70), pg_temp.key(1), 'email', 'medical-declaration-1@example.test', 'x', 'app', null, now());
insert into public.signing_session_items (session_id, position, statement_id, statement_party, statement_digest)
values (pg_temp.key(70), 0, pg_temp.key(62), 'commission_member', repeat('b', 64));
select throws_ok($$
  insert into public.work_accident_statement_signatures
    (organization_id, client_id, case_id, statement_id, party, document, storage_path, printed_data,
     signer_account_id, signer_name, channel, address, code_sent_at, code_verified_at, digest_before,
     digest_after, certificate_serial, signing_session_id)
  select pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), s.id, 'commission_member', 'typed_copy',
    s.storage_prefix || '/typed-copy-0a1b2c3d.pdf', '{}', pg_temp.key(1), 'Membru', 'email',
    'medical-declaration-1@example.test', now(), now(), repeat('0', 64), repeat('1', 64), '01', pg_temp.key(70)
  from public.work_accident_statements s where s.id = pg_temp.key(62) $$,
  'WAS03', null, 'no commission member files a declaration or certifies a copy of it');
select * from finish();
rollback;
