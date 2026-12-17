begin;
select plan(15);

insert into public.organizations (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Invoice owner'),
  ('22222222-0000-4000-8000-000000000002', 'Other organization');
insert into public.billing_invoices (stripe_invoice_id, organization_id, stripe_account, kind, amount_cents, currency, issued_at, oblio_series, oblio_number, oblio_link, storno_of)
values
  ('in_Paid', '11111111-0000-4000-8000-000000000001', 'acct_Test', 'invoice', 100, 'eur', now(), 'SSM', '1', 'https://example.test/1', null),
  ('re_Refund', '11111111-0000-4000-8000-000000000001', 'acct_Test', 'invoice', -100, 'eur', now(), 'SSM', '2', 'https://example.test/2', 'in_Paid'),
  ('in_Pending', '11111111-0000-4000-8000-000000000001', 'acct_Test', 'invoice', 200, 'eur', null, null, null, null, null);

create function pg_temp.publish(
  invoice text default 'in_Paid', upload_id uuid default '33333333-0000-4000-8000-000000000003',
  digest text default repeat('a',64), size_bytes bigint default 163,
  org uuid default '11111111-0000-4000-8000-000000000001'
) returns table(stored_path text, backup_version_id uuid)
language sql as $$
  select * from public.publish_billing_invoice_pdf(org, invoice, upload_id, digest, size_bytes);
$$;

select is_empty(
  $$ select rolname from pg_roles where rolname in ('anon','authenticated','file_backup_copier','file_backup_dispatcher')
     and has_function_privilege(oid, 'public.publish_billing_invoice_pdf(uuid,text,uuid,text,bigint)', 'execute') $$,
  'only the service may publish the PDF'
);
savepoint disabled;
set local role service_role;
select throws_ok($$ select * from pg_temp.publish(size_bytes => 0) $$,
  '23514', null, 'the PDF must be nonempty even with recording off');
select throws_ok($$ select * from pg_temp.publish(size_bytes => 9007199254740992) $$,
  '23514', null, 'the length must be safe to serialize even when recording is disabled');
select results_eq($$ select * from pg_temp.publish() $$,
  $$ values ('11111111-0000-4000-8000-000000000001/in_Paid-33333333-0000-4000-8000-000000000003.pdf'::text, null::uuid) $$,
  'publishing without a marker needs no backup credentials');
reset role;
select is_empty($$ select from private.file_backup_versions $$, 'no non-production work');
insert into private.file_backup_deployment values (true);
select is((select backup_version_id from pg_temp.publish()), null::uuid, 'a replay after activation never manufactures work');
rollback to disabled;

insert into private.file_backup_deployment values (true);
set local role service_role;
select throws_ok($$ select * from pg_temp.publish('in_Pending') $$,
  '23514', null, 'the issuer must have confirmed the document');
select throws_ok($$ select * from pg_temp.publish(org => '22222222-0000-4000-8000-000000000002') $$,
  '23514', null, 'a different organization cannot publish this invoice');
reset role;
select is_empty($$ select from private.file_backup_versions $$, 'refused candidates create no obligations');

savepoint failed;
select private.register_file_backup('11111111-0000-4000-8000-000000000001','invoice','in_Paid',1,
  '11111111-0000-4000-8000-000000000001/other.pdf',repeat('b',64),100,'application/pdf');
select throws_ok($$ select * from pg_temp.publish() $$,
  'P0001','file_backup_version_mismatch','a conflicting registration aborts publication');
select is_empty($$ select from public.billing_invoices where pdf_path is not null $$, 'a ledger failure rolls back the path');
rollback to failed;

set local role service_role;
create temp table published as select * from pg_temp.publish();
select results_eq($$ select * from pg_temp.publish() $$, $$ select * from published $$,
  'the same upload recovers the first ID');
select throws_ok($$ select * from pg_temp.publish(size_bytes => 164) $$,
  'P0001','file_backup_version_mismatch','the same upload cannot change the byte count');
select results_eq(
  $$ select * from pg_temp.publish(upload_id => '44444444-0000-4000-8000-000000000004', digest => repeat('b',64)) $$,
  $$ select stored_path, null::uuid from published $$,
  'a competing upload sees the winning path without claiming its backup'
);
create temp table refund as select * from pg_temp.publish('re_Refund');
reset role;
select results_eq(
  $$ select v.source_id, v.version_id, v.path, v.sha256, v.size_bytes, v.revision, v.bucket from private.file_backup_versions v order by v.source_id $$,
  $$ select 'in_Paid'::text, p.backup_version_id, i.pdf_path, repeat('a',64), 163::bigint, 1, 'billing-invoices'::text
     from published p, public.billing_invoices i where i.stripe_invoice_id='in_Paid'
     union all select 're_Refund', r.backup_version_id, i.pdf_path, repeat('a',64), 163::bigint, 1, 'billing-invoices'
     from refund r, public.billing_invoices i where i.stripe_invoice_id='re_Refund' $$,
  'invoice and refund each register exactly one version against their own Stripe ID'
);

select * from finish();
rollback;
