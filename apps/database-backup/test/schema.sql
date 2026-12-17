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
  organization_id uuid, signer int references auth.users, digest text);
create table public.client_files (
  id uuid primary key, organization_id uuid not null, client_id uuid not null,
  sha256 text not null, size_bytes int not null, ready_at timestamptz,
  storage_path text generated always as (
    organization_id::text || '/' || client_id::text || '/' || id::text || '.pdf'
  ) stored unique
);
create table private.file_backup_versions (
  version_id uuid primary key default gen_random_uuid(), organization_id uuid not null,
  file_role text not null, source_id text not null, revision int not null,
  path text not null, sha256 text not null, size_bytes int not null, committed_at timestamptz not null,
  unique (organization_id, file_role, source_id, revision)
);
create table audit.events (sheet_id bigint references public.signed_sheets);
create table private.file_backup_snapshots (id integer primary key);
create table private.file_backup_snapshot_items (snapshot_id integer references private.file_backup_snapshots);
create table private.file_backup_deployment (enabled boolean primary key check (enabled));
create table private.records (id int primary key);

alter table public.signed_sheets enable row level security;
create policy organization on public.signed_sheets for select to authenticated
  using (organization_id = current_setting('app.organization_id')::uuid);
alter table public.client_files enable row level security;
create policy organization on public.client_files for select to authenticated
  using (organization_id = current_setting('app.organization_id')::uuid);
grant select on public.signed_sheets, public.client_files to authenticated;
