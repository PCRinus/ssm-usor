begin;
select no_plan();

select ok(provolatile = 's' and proisstrict and prosecdef and proconfig @> array['search_path=""','TimeZone=UTC'],
  'the lookup is strict, read-only and uses a fixed search path and UTC')
from pg_proc where oid = 'public.synthetic_file_obligation(uuid,uuid,uuid,text,bigint)'::regprocedure;

select gen_random_uuid() as org, gen_random_uuid() as client, gen_random_uuid() as file,
  gen_random_uuid() as version, repeat('a',64) as digest \gset
insert into private.file_backup_versions
  (version_id,organization_id,file_role,source_id,revision,path,sha256,size_bytes,content_type,committed_at)
values (:'version',:'org','client-file',:'file',1,:'org'||'/'||:'client'||'/'||:'file'||'.pdf',
  :'digest',321,'application/pdf','2026-12-17 11:00:00.123456+02');

grant file_backup_reconciler to postgres;
set local timezone = 'Europe/Bucharest';
insert into private.file_backup_deployment values (true);
select manifest as claimed from public.claim_file_backup(:'version') \gset
select is(public.synthetic_file_obligation(:'org',:'client',:'file',:'digest',321), null,
  'a pending claim supplies no proof');

update private.file_backup_versions set claim_token = null, claim_until = null,
  verified_at = '2026-12-17 11:01:00.123456+02' where version_id = :'version';
set local role file_backup_reconciler;
select public.synthetic_file_obligation(:'org',:'client',:'file',:'digest',321) as evidence \gset
reset role;
select is(:'evidence'::jsonb,
  jsonb_build_object('manifest',:'claimed'::jsonb,'verifiedAt','2026-12-17T09:01:00.123456+00:00','retirement',null),
  'the reconciler gets only the exact verified obligation with the original claim timestamps');
select ok(public.synthetic_file_obligation(gen_random_uuid(),:'client',:'file',:'digest',321) is null
  and public.synthetic_file_obligation(:'org',gen_random_uuid(),:'file',:'digest',321) is null
  and public.synthetic_file_obligation(:'org',:'client',gen_random_uuid(),:'digest',321) is null
  and public.synthetic_file_obligation(:'org',:'client',:'file',repeat('b',64),321) is null
  and public.synthetic_file_obligation(:'org',:'client',:'file',:'digest',320) is null
  and public.synthetic_file_obligation(:'org',:'client',:'file',null,321) is null,
  'organization, client, file, digest and length are all required');

delete from private.file_backup_deployment;
select is(public.synthetic_file_obligation(:'org',:'client',:'file',:'digest',321), null,
  'disabled recording hides verified copies');
insert into private.file_backup_deployment values (true);
update private.file_backup_versions set file_role = 'accident-evidence' where version_id = :'version';
select is(public.synthetic_file_obligation(:'org',:'client',:'file',:'digest',321), null,
  'a different role in the same bucket cannot match');
update private.file_backup_versions set file_role = 'client-file' where version_id = :'version';
insert into private.file_backup_retirements (version_id,reason,retired_at) values (:'version','deleted',now());
select is(public.synthetic_file_obligation(:'org',:'client',:'file',:'digest',321), null,
  'retirement invalidates proof even before marker delivery');

select * from finish();
rollback;
