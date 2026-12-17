begin isolation level repeatable read read only;
set local statement_timeout = '10min';
set local idle_in_transaction_session_timeout = 0;
set local lock_timeout = '30s';
-- COPY omits generated columns. A provider schema change must not shift the remaining fields.
do $$
declare
  source text;
begin
  foreach source in array array['users', 'identities', 'mfa_factors'] loop
    if (select array_agg(attname order by attnum) from pg_attribute
        where attrelid = (select c.oid from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='auth' and c.relname=source) and attnum > 0
          and not attisdropped and attgenerated = '')
       is distinct from
       (select array_agg(attname order by attnum) from pg_attribute
        where attrelid = format('export_auth.%I', source)::regclass and attnum > 0 and not attisdropped)
    then raise exception 'Auth export columns changed'; end if;
  end loop;
end;
$$;
select pg_export_snapshot() as snapshot \gset
\setenv EXPORT_SNAPSHOT :snapshot

-- Keep the snapshot open until both pg_dump and the restricted Auth reads have finished.
\! pg_dump --no-password --format=plain --data-only --strict-names --lock-wait-timeout=30s --snapshot="$EXPORT_SNAPSHOT" --table='(public|audit|private).*' --exclude-table=private.file_backup_deployment --exclude-table-data=private.file_backup_snapshots --exclude-table-data=private.file_backup_snapshot_items --table=public.signed_sheets --table=audit.events --table=supabase_migrations.schema_migrations
\if :SHELL_ERROR
  do $$ begin raise exception 'Application dump failed'; end $$;
\endif

select format('COPY auth.users (%s) FROM stdin;', string_agg(quote_ident(attname), ', ' order by attnum))
from pg_attribute where attrelid = 'export_auth.users'::regclass and attnum > 0 and not attisdropped;
copy (select * from export_auth.users) to stdout;
select '\.';
select format('COPY auth.identities (%s) FROM stdin;', string_agg(quote_ident(attname), ', ' order by attnum))
from pg_attribute where attrelid = 'export_auth.identities'::regclass and attnum > 0 and not attisdropped;
copy (select * from export_auth.identities) to stdout;
select '\.';
select format('COPY auth.mfa_factors (%s) FROM stdin;', string_agg(quote_ident(attname), ', ' order by attnum))
from pg_attribute where attrelid = 'export_auth.mfa_factors'::regclass and attnum > 0 and not attisdropped;
copy (select * from export_auth.mfa_factors) to stdout;
select '\.';
commit;
