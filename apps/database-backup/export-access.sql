begin;
create schema export_auth;
revoke all on schema export_auth from public;

-- Supabase's postgres can read Auth but cannot grant USAGE on its schema.
do $$
declare
  source text;
  columns text;
begin
  foreach source in array array['users', 'identities', 'mfa_factors'] loop
    select string_agg(quote_ident(attname), ', ' order by attnum) into columns
    from pg_attribute
    where attrelid = format('auth.%I', source)::regclass and attnum > 0
      and not attisdropped and attgenerated = '';
    execute format('create view export_auth.%I as select %s from auth.%I', source, columns, source);
  end loop;
end;
$$;

grant usage on schema public, private, audit, export_auth, supabase_migrations to database_export;
grant select on all tables in schema public, private, audit, export_auth to database_export;
grant select on all sequences in schema public, private, audit to database_export;
grant select on supabase_migrations.schema_migrations to database_export;
do $$
begin
  if to_regclass('private.file_backup_deployment') is not null then
    revoke select on private.file_backup_deployment from database_export;
  end if;
end;
$$;
commit;
