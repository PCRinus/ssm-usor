create function public.synthetic_file_obligation(
  p_organization_id uuid, p_client_id uuid, p_file_id uuid, p_sha256 text, p_size_bytes bigint
) returns jsonb
language sql stable strict security definer set search_path = '' set timezone = 'UTC' as $$
  select private.file_backup_obligation(v, null)
  from private.file_backup_versions v
  where exists (select from private.file_backup_deployment)
    and v.organization_id = p_organization_id and v.file_role = 'client-file'
    and v.source_id = p_file_id::text and v.revision = 1
    and v.path = p_organization_id::text || '/' || p_client_id::text || '/' || p_file_id::text || '.pdf'
    and v.content_type = 'application/pdf' and v.sha256 = p_sha256 and v.size_bytes = p_size_bytes
    and v.verified_at is not null
    and not exists (select from private.file_backup_retirements r where r.version_id = v.version_id);
$$;

revoke all on function public.synthetic_file_obligation from public, anon, authenticated, service_role;
grant execute on function public.synthetic_file_obligation to file_backup_reconciler;
