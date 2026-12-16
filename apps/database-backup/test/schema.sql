create schema auth;
create schema audit;
create schema private;
create schema storage;
create schema supabase_migrations;
create table auth.users (id int primary key, email text, normalized text generated always as (lower(email)) stored, encrypted_password text);
create table auth.identities (user_id int references auth.users, provider text, extra text);
create table auth.mfa_factors (user_id int references auth.users, secret text);
create table auth.sessions (token text);
create table auth.refresh_tokens (token text);
create table storage.objects (name text);
create table supabase_migrations.schema_migrations (version text primary key);
create table public.signed_sheets (id bigint generated always as identity primary key,
  organization_id int, signer int references auth.users, digest text);
create table audit.events (sheet_id bigint references public.signed_sheets);
create table private.file_backup_deployment (enabled boolean primary key check (enabled));
create table private.records (id int primary key);

alter table public.signed_sheets enable row level security;
create policy organization on public.signed_sheets for select to authenticated
  using (organization_id = current_setting('app.organization_id')::int);
grant select on public.signed_sheets to authenticated;
