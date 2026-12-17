begin;
select plan(18);

create function pg_temp.register(
  role_name text, source text, name text, mime text default 'application/pdf', rev integer default 1
) returns uuid language sql as $$
  select private.register_file_backup('11111111-0000-4000-8000-000000000001', role_name, source, rev,
    '11111111-0000-4000-8000-000000000001/' || name, repeat('a',64), 100, mime);
$$;

select is_empty(
  $$ select rolname from pg_roles where rolname in
       ('anon', 'authenticated', 'service_role', 'file_backup_copier', 'file_backup_dispatcher')
     and has_function_privilege(oid, 'private.register_file_backup(uuid,text,text,integer,text,text,bigint,text)', 'execute') $$,
  'only trusted publication functions can register arbitrary source metadata'
);
select is(pg_temp.register('invoice', 'in_B7', 'INV-1.pdf'), null::uuid, 'disabled publication returns no ID');
select is_empty($$select from private.file_backup_versions$$, 'disabled publication creates no work');
insert into private.file_backup_deployment values (true);

select throws_ok($$ select pg_temp.register('unclassified','77777777-0000-4000-8000-000000000001','file') $$,
  '23502', null, 'an unknown role has no source bucket');
select throws_ok($$ select pg_temp.register('invoice','in_B7','INV-1.pdf','application/pdf',2) $$,
  '23514', null, 'a stored invoice only has revision one');
select throws_ok($$ select pg_temp.register('invoice','INV','INV-1.pdf') $$,
  '23514', null, 'the source is a Stripe ID');
select throws_ok($$ select pg_temp.register('invoice','in_B7','../INV-1.pdf') $$,
  '23514', null, 'traversal cannot become a lease');
select throws_ok($$ select pg_temp.register('paper-original','77777777-0000-4000-8000-000000000001',
  '22222222-0000-4000-8000-000000000001/work-accidents/33333333-0000-4000-8000-000000000001/statements/77777777-0000-4000-8000-000000000001/id-photo') $$,
  '23514', null, 'a temporary photo never becomes readable through a lease');
select throws_ok($$ select pg_temp.register('signed','77777777-0000-4000-8000-000000000002',
  '22222222-0000-4000-8000-000000000001/work-accidents/33333333-0000-4000-8000-000000000001/statements/77777777-0000-4000-8000-000000000001/signed-1234abcd.pdf') $$,
  '23514', null, 'a different statement cannot claim this PDF');

select throws_ok($$ select pg_temp.register('client-file','not-a-uuid','file.jpg') $$,
  '23514', null, 'a malformed source ID is a constraint violation');
select throws_ok($$ select pg_temp.register('client-file','77777777-0000-0000-0000-000000000001','file.jpg') $$,
  '23514', null, 'source UUIDs have a valid version and variant');
select throws_ok($$ select pg_temp.register('signed','77777777-0000-4000-8000-000000000001',
  'wrong/work-accidents/33333333-0000-4000-8000-000000000001/statements/77777777-0000-4000-8000-000000000001/signed-1234abcd.pdf') $$,
  '23514', null, 'a statement needs a client ID');
select throws_ok($$ select pg_temp.register('signed','77777777-0000-4000-8000-000000000001',
  '22222222-0000-4000-8000-000000000001/work-accidents/wrong/statements/77777777-0000-4000-8000-000000000001/signed-1234abcd.pdf') $$,
  '23514', null, 'a statement needs a case ID');

create temp table sources as
select role_name, expected_bucket, source, mime, pg_temp.register(role_name, source, name, mime) as id
from (values
  ('invoice', 'billing-invoices', 're_X123', 'INV-1.pdf', 'application/pdf'),
  ('client-file', 'client-files', '77777777-0000-4000-8000-000000000001', 'client/photo.jpg', 'image/jpeg'),
  ('issued-word', 'documents', '77777777-0000-4000-8000-000000000001', '1.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
  ('typed-copy', 'work-accident-statements', '77777777-0000-4000-8000-000000000001',
   '22222222-0000-4000-8000-000000000001/work-accidents/33333333-0000-4000-8000-000000000001/statements/77777777-0000-4000-8000-000000000001/typed-copy-1234abcd.pdf', 'application/pdf')
) as input(role_name, expected_bucket, source, name, mime);

select is(pg_temp.register('invoice', 're_X123', 'INV-1.pdf'),
  (select id from sources where role_name = 'invoice'), 'a replay returns the original ID');
select throws_ok($$ select pg_temp.register('client-file','77777777-0000-4000-8000-000000000001','client/photo.jpg','image/png') $$,
  'P0001', 'file_backup_version_mismatch', 'a replay cannot replace the original content type');
select set_eq($$ select * from public.dispatch_file_backups(10) $$, $$ select id from sources $$,
  'the dispatcher receives one ID per committed role');

insert into storage.objects (bucket_id, name)
select b, path from private.file_backup_versions cross join unnest(array['documents','client-files','work-accident-statements','billing-invoices']) b;
create temp table claims as select manifest from sources cross join lateral public.claim_file_backup(id);
select set_eq(
  $$ select manifest->>'fileRole' as role_name, manifest->>'bucket' as bucket, manifest->>'sourceId' as source, manifest->>'contentType' as mime from claims $$,
  $$ select role_name, expected_bucket, source, mime from sources $$,
  'the claim preserves the role, bucket, source ID and content type'
);
grant file_backup_copier to postgres;
set local role file_backup_copier;
select jsonb_agg(bucket_id || '/' || name order by bucket_id, name) as visible from storage.objects \gset
reset role;
select is(:'visible'::jsonb, (select jsonb_agg(bucket || '/' || path order by bucket, path) from private.file_backup_versions),
  'identical keys in the other three buckets remain invisible');

select * from finish();
rollback;
