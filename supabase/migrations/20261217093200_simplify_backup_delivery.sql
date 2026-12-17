-- One copy Worker dispatches, copies and delivers retirement markers.
grant execute on function public.dispatch_file_backups(integer) to file_backup_copier;
revoke execute on function public.dispatch_file_backups(integer) from file_backup_dispatcher;
revoke usage on schema public from file_backup_dispatcher;
drop role file_backup_dispatcher;
