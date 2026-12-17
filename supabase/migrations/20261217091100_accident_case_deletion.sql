create trigger retire_accident_statement_files after delete on public.work_accident_statements
  for each row execute function private.retire_deleted_files(
    'signed', 'typed-copy', 'attested-original', 'paper-original'
  );

create trigger retire_document_revision_files after delete on public.document_revisions
  for each row execute function private.retire_deleted_files(
    'draft-word', 'draft-pdf', 'issued-word', 'issued-pdf', 'signed-copy'
  );

create function private.work_accident_folder_objects(accident public.work_accident_cases)
returns table (bucket text, path text)
language sql stable set search_path = '' as $$
  select o.bucket_id, o.name
  from storage.objects o
  where o.bucket_id = 'work-accident-statements'
    and starts_with(o.name, accident.organization_id::text || '/' || accident.client_id::text
      || '/work-accidents/' || accident.id::text || '/statements/')
  union all
  select o.bucket_id, o.name
  from public.client_documents d
  join storage.objects o on o.bucket_id = 'documents'
    and starts_with(o.name, accident.organization_id::text || '/' || accident.client_id::text || '/' || d.id::text || '/')
  where d.work_accident_case_id = accident.id;
$$;

create function public.work_accident_objects_to_remove(p_client_id uuid, p_case_id uuid)
returns table (statement_paths text[], document_paths text[])
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := public.current_organization_id();
  accident public.work_accident_cases;
begin
  if not public.is_organization_owner() then raise insufficient_privilege; end if;
  perform from public.clients
  where id = p_client_id and organization_id = org and archived_at is null and stage = 'client'
  for share;
  if not found then raise no_data_found; end if;

  select * into accident from public.work_accident_cases
  where id = p_case_id and client_id = p_client_id and organization_id = org
  for no key update;
  if not found then raise no_data_found; end if;
  if accident.deleting_at is null then raise insufficient_privilege; end if;

  -- One snapshot for both decisions, one response row regardless of the PostgREST row limit.
  return query
  with objects as (
    select o.*, exists (
      select from private.file_backup_versions v
      where v.bucket = o.bucket and v.path = o.path and v.verified_at is null
    ) as held
    from private.work_accident_folder_objects(accident) o
  ), deferred as (
    insert into private.deferred_file_removals (organization_id, bucket, path)
    select org, bucket, path from objects
    where held and exists (select from private.file_backup_deployment)
    on conflict do nothing
  )
  select array(select path from objects where bucket = 'work-accident-statements' and not held),
         array(select path from objects where bucket = 'documents' and not held);
end;
$$;

revoke all on function private.work_accident_folder_objects, public.work_accident_objects_to_remove
  from public, anon, authenticated, service_role;
grant execute on function public.work_accident_objects_to_remove to authenticated;

create or replace function public.remove_work_accident_document_rows()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and
    (old.organization_id is distinct from public.current_organization_id() or not public.is_organization_owner()) then
    raise insufficient_privilege;
  end if;

  -- Verification can finish between listing and DELETE. The deferred request still owns cleanup.
  if exists (
    select from private.work_accident_folder_objects(old) o
    where old.deleting_at is null or not (
      exists (
        select from private.deferred_file_removals r
        where r.organization_id = old.organization_id and r.bucket = o.bucket and r.path = o.path
      ) or (
        not exists (select from private.file_backup_deployment)
        and exists (
          select from private.file_backup_versions v
          where v.bucket = o.bucket and v.path = o.path and v.verified_at is null
        )
      )
    )
  ) then
    raise exception 'work_accident_storage_not_empty' using errcode = 'WAS02';
  end if;
  delete from public.document_signed_copies s
    using public.client_documents d
    where s.document_id = d.id and d.work_accident_case_id = old.id;
  delete from public.document_revisions r
    using public.client_documents d
    where r.document_id = d.id and d.work_accident_case_id = old.id;
  return old;
end;
$$;
