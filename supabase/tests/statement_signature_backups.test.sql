begin;
select no_plan();

create function pg_temp.key(n int) returns uuid language sql immutable as $$
  select ('a7d00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;
create function pg_temp.path(file text) returns text language sql immutable as $$
  select pg_temp.key(10) || '/' || pg_temp.key(20) || '/work-accidents/' || pg_temp.key(40)
    || '/statements/' || pg_temp.key(60) || '/' || file;
$$;
create function pg_temp.service(n int) returns void language sql as $$
  select set_config('role', 'service_role', true),
    set_config('request.jwt.claims', '{"role":"service_role"}', true),
    set_config('request.headers', json_build_object('x-audit-actor', pg_temp.key(n))::text, true);
$$;

insert into auth.users (id, email) select pg_temp.key(n), 'statement-' || n || '@example.test'
from generate_series(1, 2) n;
insert into public.organizations (id, name) values (pg_temp.key(10), 'Consult');
insert into public.organization_members (user_id, organization_id, role)
values (pg_temp.key(1), pg_temp.key(10), 'owner');
insert into public.clients (id, organization_id, legal_name, cui, stage)
values (pg_temp.key(20), pg_temp.key(10), 'Rapid Livrări S.R.L.', '1590082', 'client');
insert into public.employees (id, organization_id, client_id, first_name, last_name, job_title, hired_at)
values (pg_temp.key(30), pg_temp.key(10), pg_temp.key(20), 'Ioana', 'Pătrașcu', 'Gestionar', '2022-03-03');
insert into public.employee_signing_agreements (employee_id, organization_id, client_id, state, signed_at, text_version)
values (pg_temp.key(30), pg_temp.key(10), pg_temp.key(20), 'signed_on_paper', now(), 2);
insert into public.client_participants (id, organization_id, client_id, kind, employee_id, user_id)
values (pg_temp.key(35), pg_temp.key(10), pg_temp.key(20), 'employee', pg_temp.key(30), pg_temp.key(2));
insert into public.work_accident_cases
  (id, organization_id, client_id, kind, occurred_at, outside_company_name, outside_address, description, suggested_route, start)
values (pg_temp.key(40), pg_temp.key(10), pg_temp.key(20), 'accident', now(), 'Rapid Livrări',
  'Cluj-Napoca', 'Cădere la rampă.', 'commission', 'event');
insert into public.work_accident_commission_members (organization_id, client_id, case_id, user_id, role, sort_order)
values (pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(1), 'chair', 0);
insert into public.work_accident_statements (id, organization_id, client_id, case_id, employee_id, role, statement_text)
values (pg_temp.key(60), pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(30), 'witness', 'Am văzut.');
insert into public.signing_sessions (id, account_id, channel, address, code_hash, place, participant_id, verified_at)
values (pg_temp.key(70), pg_temp.key(2), 'sms', '+40731000902', 'x', 'portal', pg_temp.key(35), now()),
  (pg_temp.key(71), pg_temp.key(1), 'email', 'statement-1@example.test', 'x', 'app', null, now());
insert into public.signing_session_items (session_id, position, statement_id, statement_party, statement_digest)
values (pg_temp.key(70), 0, pg_temp.key(60), 'declarant', repeat('a', 64)),
  (pg_temp.key(71), 0, pg_temp.key(60), 'commission_member', repeat('a', 64));
insert into storage.objects (id, bucket_id, name, metadata)
select pg_temp.key(n), 'work-accident-statements', pg_temp.path(file), jsonb_build_object('size', n, 'mimetype', 'application/pdf')
from (values (80, 'signed-aaaaaaaa.pdf'), (81, 'typed-copy-bbbbbbbb.pdf'),
  (82, 'attested-original-bbbbbbbb.pdf'), (83, 'id-photo'), (84, 'paper-original-0123456789abcdef0123456789abcdef'),
  (85, 'signed-cccccccc.pdf')) as objects(n, file);

create function pg_temp.publish(kind text, changes jsonb default '{}')
returns table (committed boolean, backup_version_id uuid, attested_backup_version_id uuid) language sql as $$
  select * from public.finalize_statement_signature(
    jsonb_build_object(
      'organization_id', pg_temp.key(10), 'client_id', pg_temp.key(20), 'case_id', pg_temp.key(40),
      'statement_id', pg_temp.key(60), 'signer_name', 'Semnatar', 'signed_at', now(), 'certificate_serial', '01',
      'digest_before', repeat('0',64), 'printed_data', '{"statement":{"pageCount":1}}'::jsonb
    ) || case when kind = 'signed' then jsonb_build_object(
      'party', 'declarant', 'document', 'statement', 'signer_account_id', pg_temp.key(2),
      'signing_session_id', pg_temp.key(70), 'channel', 'sms', 'address', '+40731000902',
      'storage_path', pg_temp.path('signed-aaaaaaaa.pdf'), 'object_id', pg_temp.key(80),
      'size_bytes', 80, 'digest_after', repeat('1',64)
    ) else jsonb_build_object(
      'party', 'commission_member', 'document', 'typed_copy', 'signer_account_id', pg_temp.key(1),
      'signing_session_id', pg_temp.key(71), 'channel', 'email', 'address', 'statement-1@example.test',
      'storage_path', pg_temp.path('typed-copy-bbbbbbbb.pdf'), 'object_id', pg_temp.key(81),
      'size_bytes', 81, 'digest_after', repeat('2',64)
    ) end || case when kind = 'filing' then jsonb_build_object(
      'attested_original_path', pg_temp.path('attested-original-bbbbbbbb.pdf'),
      'attested_original_object_id', pg_temp.key(82), 'attested_original_size_bytes', 82,
      'attested_original_digest', repeat('3',64)
    ) else '{}'::jsonb end || changes,
    repeat('a',64), jsonb_build_object('statement_text', 'Am văzut.', 'requested_at', now(),
      'state', case kind when 'signed' then 'requested' when 'paper' then 'on_paper' else 'signed' end), 'commission'
  );
$$;

select is_empty($$ select rolname from pg_roles where rolname in
  ('anon','authenticated','file_backup_copier','file_backup_dispatcher')
  and has_function_privilege(oid, 'public.finalize_statement_signature(jsonb,text,jsonb,text)', 'execute') $$,
  'only the service can publish');
select ok(not has_table_privilege('service_role', 'public.work_accident_statement_signatures', 'insert'),
  'the service cannot skip registration');
savepoint disabled;
select pg_temp.service(2);
select results_eq($$ select * from pg_temp.publish('signed') $$, $$ values (true,null::uuid,null::uuid) $$,
  'disabled signing creates no obligation');
select pg_temp.service(1);
select results_eq($$ select * from pg_temp.publish('filing') $$, $$ values (true,null::uuid,null::uuid) $$,
  'disabled filing commits both files');
select results_eq($$ select * from pg_temp.publish('filing') $$, $$ values (true,null::uuid,null::uuid) $$,
  'disabled filing replays');
reset role;
select is_empty($$ select from private.file_backup_versions $$, 'no pending work');
insert into private.file_backup_deployment values (true);
select throws_ok($$ select pg_temp.publish('signed') $$, 'PT500', 'file_backup_version_mismatch',
  'replay cannot register a pre-activation version');
rollback to disabled;

insert into private.file_backup_deployment values (true);
savepoint paper;
update public.work_accident_statements set state = 'on_paper';
select pg_temp.service(1);
select throws_ok($$ select public.publish_statement_paper_original(
  pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(60), pg_temp.key(1),
  pg_temp.key(83), pg_temp.path('id-photo'), repeat('9',64), 83, 'application/pdf'
) $$, '23514', null, 'the ID photo cannot become a paper original even with matching metadata');
select backup_version_id as paper_id from public.publish_statement_paper_original(
  pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(60), pg_temp.key(1),
  pg_temp.key(84), pg_temp.path('paper-original-0123456789abcdef0123456789abcdef'), repeat('9',64), 84, 'application/pdf'
) \gset
select lives_ok($$ select pg_temp.publish('paper') $$, 'a paper statement still gets its certified copy');
select is((select backup_version_id from public.publish_statement_paper_original(
  pg_temp.key(10), pg_temp.key(20), pg_temp.key(40), pg_temp.key(60), pg_temp.key(1),
  pg_temp.key(84), pg_temp.path('paper-original-0123456789abcdef0123456789abcdef'), repeat('9',64), 84, 'application/pdf'
)), :'paper_id'::uuid, 'the original still replays after filing');
reset role;
select results_eq($$ select file_role from private.file_backup_versions order by file_role $$,
  $$ values ('paper-original'), ('typed-copy') $$, 'certification adds only the typed copy');
rollback to paper;

savepoint deleting;
select count(*) from public.prepare_work_accident_delete(pg_temp.key(20),pg_temp.key(40));
select throws_ok($$ select pg_temp.publish('signed') $$, 'WAC01', null, 'deletion won before publication');
rollback to deleting;
savepoint switched;
update public.work_accident_statements set state = 'on_paper';
select throws_ok($$ select pg_temp.publish('signed') $$, 'WAS03', null,
  'a change to paper requires a different action, not another code');
rollback to switched;
savepoint stale;
update public.work_accident_statements set statement_text = 'Alt text.';
select throws_ok($$ select pg_temp.publish('signed') $$, 'WAS09', null, 'a change during rendering blocks signing');
rollback to stale;
savepoint mime;
update storage.objects set metadata = '{"size":80,"mimetype":"image/jpeg"}' where id = pg_temp.key(80);
select throws_ok($$ select pg_temp.publish('signed') $$, '23514', null, 'the object must be a PDF');
rollback to mime;
savepoint archived;
update public.clients set archived_at = now();
select throws_ok($$ select pg_temp.publish('signed') $$, 'CLA01', null, 'an archived client blocks new evidence');
rollback to archived;
select pg_temp.service(2);
select throws_ok($$ select pg_temp.publish('signed', '{"size_bytes":79}') $$, '23514', null, 'wrong length');
select throws_ok($$ select pg_temp.publish('signed', '{"digest_after":"wrong"}') $$, '23514', null, 'bad digest');
select throws_ok($$ select pg_temp.publish('signed', jsonb_build_object('object_id', pg_temp.key(85))) $$,
  '23514', null, 'another object at another path');
select throws_ok($$ select pg_temp.publish('signed', jsonb_build_object('object_id', pg_temp.key(83),
  'storage_path', pg_temp.path('id-photo'), 'size_bytes', 83)) $$, '22023', null,
  'even matching PDF metadata cannot publish the ID photo');
select throws_ok($$ select pg_temp.publish('signed', '{"address":"other"}') $$, 'SIG09', null, 'session still checked');
reset role;
select is_empty($$ select from private.file_backup_versions $$, 'no obligations for rejected signatures');

select pg_temp.service(2);
select backup_version_id as signed_id from pg_temp.publish('signed') \gset
select throws_ok($$ select pg_temp.publish('signed', jsonb_build_object('object_id', pg_temp.key(85),
  'storage_path', pg_temp.path('signed-cccccccc.pdf'), 'size_bytes', 85)) $$,
  'WAS03', null, 'a competing attempt loses');
select throws_ok($$ select pg_temp.publish('signed', '{"size_bytes":79}') $$,
  'PT500', null, 'a mismatched replay cannot authorize removal');
reset role;
select throws_ok($$ select public.prepare_work_accident_delete(pg_temp.key(20),pg_temp.key(40)) $$,
  'WAS05', null, 'a committed signature prevents case deletion');
select throws_ok($$ select pg_temp.publish('filing', '{"attested_original_size_bytes":81}') $$,
  '23514', null, 'the second PDF must also match Storage');
select throws_ok($$ select pg_temp.publish('signed', jsonb_build_object('object_id', pg_temp.key(85))) $$,
  'PT500', null, 'a replay with another object ID cannot discard the signed PDF');
savepoint conflict;
select private.register_file_backup(pg_temp.key(10),'attested-original',pg_temp.key(60)::text,1,
  pg_temp.path('attested-original-cccccccc.pdf'),repeat('4',64),82,'application/pdf');
select throws_ok($$ select pg_temp.publish('filing') $$, 'P0001', 'file_backup_version_mismatch',
  'an attestation conflict aborts filing');
select is_empty($$ select from private.file_backup_versions where file_role = 'typed-copy' $$,
  'the copy registration rolled back');
select is((select state::text from public.work_accident_statements), 'signed', 'settlement rolled back');
rollback to conflict;

select pg_temp.service(1);
select backup_version_id as copy_id, attested_backup_version_id as attested_id from pg_temp.publish('filing') \gset
select results_eq($$ select * from pg_temp.publish('filing') $$,
  format('values (true,%L::uuid,%L::uuid)', :'copy_id', :'attested_id'), 'both IDs replay');
select throws_ok($$ select pg_temp.publish('filing', '{"attested_original_digest":null}') $$,
  'PT500', null, 'a stale attestation cannot discard the copy');
select throws_ok($$ select pg_temp.publish('filing', '{"storage_path":"other"}') $$,
  'PT500', null, 'a stale copy cannot discard the attestation');
select pg_temp.service(2);
select is((select backup_version_id from pg_temp.publish('signed')), :'signed_id'::uuid,
  'the original replays after filing replaced the current path');
reset role;
select results_eq($$ select actor_id from audit.events where table_name = 'work_accident_statement_signatures'
  and source = 'api' order by actor_id $$, $$ values (pg_temp.key(1)),(pg_temp.key(2)) $$,
  'retries do not duplicate either signer’s audit event');
select results_eq($$ select file_role, path, sha256, size_bytes from private.file_backup_versions
  where organization_id = pg_temp.key(10) and bucket = 'work-accident-statements'
    and source_id = pg_temp.key(60)::text and revision = 1 and content_type = 'application/pdf' order by file_role $$,
  $$ values ('attested-original',pg_temp.path('attested-original-bbbbbbbb.pdf'),repeat('3',64),82::bigint),
    ('signed',pg_temp.path('signed-aaaaaaaa.pdf'),repeat('1',64),80::bigint),
    ('typed-copy',pg_temp.path('typed-copy-bbbbbbbb.pdf'),repeat('2',64),81::bigint) $$,
  'the immutable evidence identifies all three exact versions without the ID photo');
select is_empty($$ select from private.file_backup_retirements $$, 'filing keeps the declarant PDF live');
savepoint gap;
delete from private.file_backup_versions where file_role = 'attested-original';
select throws_ok($$ select pg_temp.publish('filing') $$, 'PT500', null, 'a missing attestation is a gap');
select is_empty($$ select from private.file_backup_versions where file_role = 'attested-original' $$,
  'replay does not recreate a missing version');
rollback to gap;

set constraints all immediate;
update public.clients set archived_at = now();
select results_eq($$ select path from public.delete_archived_client(pg_temp.key(10),pg_temp.key(20))
  where bucket = 'work-accident-statements' order by path $$,
  $$ values (pg_temp.path('id-photo')), (pg_temp.path('paper-original-0123456789abcdef0123456789abcdef')), (pg_temp.path('signed-cccccccc.pdf')) $$,
  'only the photo and uncommitted objects can be removed immediately');
select is((select count(*) from private.file_backup_retirements where reason = 'deleted'), 3::bigint,
  'archived deletion retires each digital role');
select is((select count(*) from private.deferred_file_removals), 3::bigint,
  'all unverified files survive deletion, including the earlier signed original');

select throws_ok($$ select pg_temp.publish('filing') $$, 'PT500', 'statement_signature_mismatch',
  'a late retry after deletion cannot authorize removal of held PDFs');

select throws_ok($$ select pg_temp.publish('filing', jsonb_build_object(
  'storage_path', pg_temp.path('typed-copy-dddddddd.pdf'),
  'attested_original_path', pg_temp.path('attested-original-dddddddd.pdf')
)) $$, 'WAS03', null, 'a new attempt after deletion can discard its own uncommitted uploads');

select * from finish();
rollback;
