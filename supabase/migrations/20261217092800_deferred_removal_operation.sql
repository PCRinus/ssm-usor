-- A missing operation must still reach the lease check if Storage ever
-- returns NULL for an unknown operation.
create or replace trigger settle_deferred_removal before delete on storage.objects
  for each row when (old.bucket_id in ('documents', 'client-files', 'work-accident-statements')
    and storage.allow_only_operation('object.delete_many') is not true)
  execute function private.finish_deferred_removal();
