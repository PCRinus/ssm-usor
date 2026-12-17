begin;
select plan(15);

create function pg_temp.key(n integer) returns uuid language sql immutable as $$
  select ('a1b10000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;

insert into public.organizations (id, name) values (pg_temp.key(1), 'Rapid Livrări');
insert into public.clients (id, organization_id, legal_name, cui, stage)
values (pg_temp.key(2), pg_temp.key(1), 'Rapid Livrări S.R.L.', '1590082', 'client');
insert into public.work_accident_cases
  (id, organization_id, client_id, kind, occurred_at, outside_company_name, outside_address, description, suggested_route, start)
select pg_temp.key(n), pg_temp.key(1), pg_temp.key(2), 'accident', now(), 'Rapid Livrări S.R.L.',
  'Strada Atelierului 10', 'S-a produs o cădere.', 'commission', 'event'
from generate_series(3, 4) n;
insert into public.work_accident_victims
  (id, organization_id, client_id, case_id, outside_name, outside_employer_name, consequence)
values (pg_temp.key(5), pg_temp.key(1), pg_temp.key(2), pg_temp.key(3), 'Andrei Mihăilescu', 'Atelier Nord', 'unknown'),
  (pg_temp.key(6), pg_temp.key(1), pg_temp.key(2), pg_temp.key(3), 'Ana Dumitrescu', 'Atelier Nord', 'unknown'),
  (pg_temp.key(7), pg_temp.key(1), pg_temp.key(2), pg_temp.key(4), 'Maria Pop', 'Atelier Nord', 'unknown');
insert into public.work_accident_statements
  (id, organization_id, client_id, case_id, outside_name, outside_employer_name, role, state)
values (pg_temp.key(8), pg_temp.key(1), pg_temp.key(2), pg_temp.key(3), 'Andrei Mihăilescu', 'Atelier Nord', 'witness', 'on_paper'),
  (pg_temp.key(9), pg_temp.key(1), pg_temp.key(2), pg_temp.key(3), 'Ana Dumitrescu', 'Atelier Nord', 'witness', 'on_paper');

create function pg_temp.document(n integer, p_type text, p_case integer = null, p_victim integer = null, p_statement integer = null)
returns void language sql as $$
  insert into public.client_documents
    (id, organization_id, client_id, type_key, title, document_group,
      work_accident_case_id, work_accident_victim_id, work_accident_statement_id)
  values (pg_temp.key(n), pg_temp.key(1), pg_temp.key(2), p_type, 'Document',
    case when p_case is null then 'documentation_set'::public.document_group else 'other' end,
    pg_temp.key(p_case), pg_temp.key(p_victim), pg_temp.key(p_statement));
$$;
create function pg_temp.document_path(n integer) returns text language sql immutable as $$
  select pg_temp.key(1) || '/' || pg_temp.key(2) || '/' || pg_temp.key(n) || '/1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.docx';
$$;

select pg_temp.document(10, 'decision_training');
select pg_temp.document(11, 'accident_communication', 3);
select lives_ok($$ select pg_temp.document(12, 'accident_communication', 4) $$,
  'two cases of one client can each have a communication');
select throws_ok($$ select pg_temp.document(13, 'accident_communication', 3) $$,
  '23505', null, 'a case has only one communication even with both subsidiary owners null');
select throws_ok($$ select pg_temp.document(13, 'decision_training') $$,
  '23505', null, 'the client still has only one undated training decision');
select throws_ok($$ select pg_temp.document(13, 'accident_scene_note') $$,
  '23514', null, 'an accident document must belong to a case');
select throws_ok($$ select pg_temp.document(13, 'decision_first_aid', 3) $$,
  '23514', null, 'a client document type cannot belong to a case');
select pg_temp.document(13, 'work_accident_fiam', 3, 5);
select lives_ok($$ select pg_temp.document(14, 'work_accident_fiam', 3, 6) $$,
  'one case can have a FIAM for each victim');
set constraints all immediate;
select throws_ok($$ select pg_temp.document(15, 'work_accident_fiam', 3, 7) $$,
  '23503', null, 'a case document cannot refer to a victim of another case');
select throws_ok($$ select pg_temp.document(15, 'accident_statement', 4, null, 8) $$,
  '23503', null, 'a case document cannot refer to a statement of another case');
select pg_temp.document(15, 'accident_statement', 3, null, 8);
select lives_ok($$ select pg_temp.document(16, 'accident_statement', 3, null, 9) $$,
  'one case can have a document for each statement');

insert into public.document_revisions (organization_id, document_id, revision, docx_path)
select pg_temp.key(1), pg_temp.key(n), 1, pg_temp.document_path(n)
from generate_series(10, 16) n;
select is((select documentation_generated_type_keys::text[] from public.client_list where id = pg_temp.key(2)),
  array['decision_training'], 'the client list counts its set and excludes accident drafts');
select is((select drafts_to_issue from public.dashboard_summary where organization_id = pg_temp.key(1)),
  1, 'clients’ drafts to issue exclude accident drafts');

insert into storage.objects (bucket_id, name) values ('documents', pg_temp.document_path(11));
select throws_ok($$ delete from public.work_accident_cases where id = pg_temp.key(3) $$,
  'WAS02', null, 'case deletion waits for its document objects to be removed');
select set_config('storage.allow_delete_query', 'true', true);

delete from storage.objects where bucket_id = 'documents' and name = pg_temp.document_path(11);

select lives_ok($$ delete from public.work_accident_cases where id = pg_temp.key(3) $$,
  'an unsent case can be deleted with its documents and revisions');
select is((select array_agg(id order by id) from public.client_documents where client_id = pg_temp.key(2)),
  array[pg_temp.key(10), pg_temp.key(12)], 'case deletion leaves the set and the other case');
select is((select array_agg(document_id order by document_id) from public.document_revisions where organization_id = pg_temp.key(1)),
  array[pg_temp.key(10), pg_temp.key(12)], 'case deletion also removes the deleted case’s revisions');

select * from finish();
rollback;
