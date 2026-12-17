-- New private functions can inherit PUBLIC execute. Keep their schema out of
-- reach of the operator login even when a future function misses its revoke.
create schema backup_inventory;
revoke all on schema backup_inventory from public, anon, authenticated, service_role;
alter function private.file_backup_retention_inventory(uuid) set schema backup_inventory;
revoke usage on schema private from file_backup_inventory_reader;
grant usage on schema backup_inventory to file_backup_inventory_reader;
