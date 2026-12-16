create role file_backup_dispatcher nologin;
create role file_backup_copier nologin;

grant file_backup_dispatcher, file_backup_copier to authenticator;
grant usage on schema public to file_backup_dispatcher, file_backup_copier;
grant execute on function public.dispatch_file_backups(integer) to file_backup_dispatcher;
grant execute on function public.claim_file_backup(uuid), public.complete_file_backup(uuid, uuid)
  to file_backup_copier;

create index file_backup_claimed_path_idx on private.file_backup_versions (path)
  where claim_token is not null;

create function private.claimed_backup_source(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from private.file_backup_deployment)
    and exists (
      select from private.file_backup_versions
      where path = p_path and claim_token is not null and claim_until > statement_timestamp()
    );
$$;

revoke all on function private.claimed_backup_source(text) from public, anon, authenticated, service_role;
grant execute on function private.claimed_backup_source(text) to file_backup_copier;
grant usage on schema storage to file_backup_copier;
grant select on storage.objects to file_backup_copier;

create policy "copier reads only leased documents" on storage.objects
  for select to file_backup_copier
  using (bucket_id = 'documents' and private.claimed_backup_source(name));
