begin;
select plan(10);

select ok(not rolcanlogin and not rolbypassrls and not rolsuper and not rolcreaterole
  and not has_schema_privilege(oid, 'public', 'create')
  and not has_schema_privilege(oid, 'private', 'usage')
  and not has_schema_privilege(oid, 'storage', 'usage')
  and not exists (select from pg_auth_members where member = r.oid),
  'the monitor cannot log in, escalate or access private or storage schemas')
from pg_roles r where rolname = 'file_backup_monitor';
select results_eq(
  $$ select member::regrole from pg_auth_members where roleid = 'file_backup_monitor'::regrole
     and (set_option or inherit_option) $$,
  $$ select 'authenticator'::regrole $$,
  'only the authenticator can assume the monitor role'
);
select is_empty(
  $$ select relname from pg_class where relnamespace in ('public'::regnamespace,'private'::regnamespace,'storage'::regnamespace)
     and relkind in ('r','p','v','m','f') and (
       has_table_privilege('file_backup_monitor',oid,'select,insert,update,delete,truncate,references,trigger,maintain')
       or has_any_column_privilege('file_backup_monitor',oid,'select,insert,update,references')) $$,
  'no direct table or column privileges'
);
select results_eq(
  $$ select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and prosecdef
     and has_function_privilege('file_backup_monitor',oid,'execute') $$,
  $$ select 'public.file_backup_health()'::regprocedure $$,
  'only the aggregate RPC can elevate the monitor'
);
select is_empty(
  $$ select rolname from pg_roles where rolname in ('anon','authenticated','service_role','authenticator',
       'file_backup_copier','file_backup_dispatcher','file_backup_reconciler','file_backup_retirement_writer',
       'file_backup_inventory_reader','file_removal_worker')
     and has_function_privilege(oid,'public.file_backup_health()','execute') $$,
  'application and other backup roles cannot read health'
);
select ok(provolatile = 's' and prosecdef and proconfig @> array['search_path=""','TimeZone=UTC'],
  'the definer reads one statement snapshot with an empty search path and UTC timestamps')
from pg_proc where oid = 'public.file_backup_health()'::regprocedure;

grant file_backup_monitor to postgres;
insert into private.file_backup_deployment values (true);
set local timezone = 'UTC';
select is(public.file_backup_health(), jsonb_build_object(
  'observedAt', statement_timestamp(), 'versionCount', 0, 'deletionCount', 0,
  'pendingCopies', 0, 'overdueCopies', 0, 'oldestPendingAt', null,
  'pendingMarkers', 0, 'oldestMarkerAt', null, 'pendingRemovals', 0, 'oldestRemovalAt', null,
  'priority', jsonb_build_object('due', 0, 'onTime', 0), 'other', jsonb_build_object('due', 0, 'onTime', 0)
), 'an enabled empty ledger has zero counts and no pending ages');

with roles as (
  select gen_random_uuid() as org, gen_random_uuid() as source, role_name
  from unnest(array[
    'signed-sheet', 'test-sheet', 'itm-report', 'signing-agreement', 'issued-word', 'issued-pdf',
    'signed-copy', 'signed', 'typed-copy', 'attested-original', 'paper-original', 'invoice',
    'client-file', 'accident-evidence', 'draft-word', 'draft-pdf', 'evacuation-plan'
  ]) role_name
)
insert into private.file_backup_versions (
  organization_id, file_role, source_id, revision, path, sha256, size_bytes, content_type, committed_at, verified_at
)
select org, role_name, case when role_name = 'invoice' then 'in_Test' else source::text end, 1,
  org || '/' || case when role_name in ('signed','typed-copy','attested-original','paper-original') then
    gen_random_uuid() || '/work-accidents/' || gen_random_uuid() || '/statements/' || source || '/' ||
    case when role_name = 'paper-original' then 'paper-original-' || repeat('a',32) else role_name || '-1234abcd.pdf' end
    else role_name || '.pdf' end,
  repeat('a',64), 100, 'application/pdf', now() - interval '10 minutes',
  case when role_name in ('client-file','accident-evidence','draft-word','draft-pdf','evacuation-plan')
    then now() - interval '4 minutes' else now() - interval '5 minutes' end
from roles;
select is(public.file_backup_health()->'priority', '{"due":12,"onTime":12}'::jsonb,
  'only signed and issued roles including statements and invoices are due after ten minutes');
delete from private.file_backup_versions;

set local timezone = 'Europe/Bucharest';
-- Separate statements would move the deadline boundaries between insertion and observation.
do $$
declare
  t timestamptz := statement_timestamp();
  org uuid := gen_random_uuid();
begin
  insert into private.file_backup_versions (
    organization_id, file_role, source_id, revision, path, sha256, size_bytes, content_type,
    committed_at, verified_at, claim_token, claim_until
  )
  select org, role_name, gen_random_uuid(), n, org || '/' || role_name || n || '.pdf',
    repeat('a',64), 100, 'application/pdf', committed, verified,
    case when n = 6 then gen_random_uuid() end, case when n = 6 then t + interval '5 minutes' end
  from (values ('signed-sheet', interval '5 minutes'), ('draft-pdf', interval '15 minutes')) roles(role_name, target)
  cross join lateral (values
    (1, t - target - interval '24 hours', t - interval '24 hours'),
    (2, t - target - interval '24 hours' + interval '1 microsecond', t - interval '24 hours' + interval '1 microsecond'),
    (3, t - target - interval '1 hour', t - interval '1 hour' + interval '1 microsecond'),
    (4, t - target, null),
    (5, t - target + interval '1 microsecond', null),
    (6, t - interval '30 minutes' + case when role_name = 'draft-pdf' then interval '1 microsecond' else interval '0' end, null),
    (7, t - interval '10 minutes', t - interval '9 minutes')
  ) cases(n, committed, verified);

  insert into private.file_backup_retirements (
    version_id, reason, retired_at, marker_verified_at, marker_claim_token, marker_due_at
  )
  select version_id, case when file_role = 'draft-pdf' then 'replaced' else 'deleted' end,
    case when revision = 1 then t - interval '12 hours'
         when file_role = 'signed-sheet' then t - interval '25 minutes' else t - interval '20 minutes' end,
    case when revision = 1 then t end, case when revision = 6 then gen_random_uuid() end, t + interval '5 minutes'
  from private.file_backup_versions where revision = 6 or (revision = 1 and file_role = 'signed-sheet');

  insert into private.deferred_file_removals (organization_id, bucket, path, requested_at, removed_at, claim_token, due_at)
  values
    (org, 'documents', org || '/done.pdf', t - interval '1 hour', t, null, t),
    (org, 'documents', org || '/leased.pdf', t - interval '40 minutes', null, gen_random_uuid(), t + interval '5 minutes'),
    (org, 'documents', org || '/due.pdf', t - interval '2 minutes', null, null, t);

  set local role file_backup_monitor;
  create temp table sample as select statement_timestamp() as observed, public.file_backup_health() as health;
  reset role;
end;
$$;
set local timezone = 'UTC';
select is(health, jsonb_build_object(
  'observedAt', observed, 'versionCount', 14, 'deletionCount', 2,
  'pendingCopies', 6, 'overdueCopies', 1, 'oldestPendingAt', observed - interval '30 minutes',
  'pendingMarkers', 2, 'oldestMarkerAt', observed - interval '25 minutes',
  'pendingRemovals', 2, 'oldestRemovalAt', observed - interval '40 minutes',
  'priority', jsonb_build_object('due', 5, 'onTime', 2), 'other', jsonb_build_object('due', 4, 'onTime', 1)
), 'deadlines in (yesterday, now] include pending work, exact verification is on time and leases never reset ages')
from sample;

delete from private.file_backup_deployment;
set local role file_backup_monitor;
select public.file_backup_health() is null as disabled \gset
reset role;
select ok(:'disabled', 'a missing deployment marker hides the populated ledger');

select * from finish();
rollback;
