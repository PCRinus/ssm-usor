-- Storage owns the table, so we can replace the existing trigger but cannot
-- rename it. Batch skips must run before the keep_* guards abort the batch.
create trigger isolate_deferred_batch before delete on storage.objects
  for each row when (old.bucket_id in ('documents', 'client-files', 'work-accident-statements')
    and storage.allow_only_operation('object.delete_many'))
  execute function private.finish_deferred_removal();

create or replace trigger settle_deferred_removal before delete on storage.objects
  for each row when (old.bucket_id in ('documents', 'client-files', 'work-accident-statements')
    and not storage.allow_only_operation('object.delete_many'))
  execute function private.finish_deferred_removal();

create or replace function private.pin_removal_source()
returns trigger language plpgsql set search_path = '' as $$
declare
  source storage.objects;
begin
  if new.bucket = 'billing-invoices' then return null; end if;
  -- A reference trigger can already hold the key. Never wait here for a
  -- Storage mutation holding the object and waiting for that same key.
  select * into source from storage.objects
  where bucket_id = new.bucket and name = new.path and archived_at is null
    and not is_delete_marker and not is_versioned and private.is_backup_uuid(version)
    and metadata ->> 'size' = new.size_bytes::text and metadata ->> 'mimetype' = new.content_type
  for share nowait;
  perform private.require_available_key(new.bucket, new.path);
  if source.id is not null then
    update private.file_backup_versions set storage_id = source.id, storage_version = source.version
    where version_id = new.version_id;
  end if;
  return null;
end;
$$;

create or replace function private.guard_storage_key()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (old.bucket_id, old.name) is distinct from (new.bucket_id, new.name) then
    perform private.require_available_key(b, k)
    from (values (old.bucket_id, old.name), (new.bucket_id, new.name)) keys(b, k)
    order by b, k;
  else
    perform private.require_available_key(new.bucket_id, new.name);
  end if;
  return null;
end;
$$;
