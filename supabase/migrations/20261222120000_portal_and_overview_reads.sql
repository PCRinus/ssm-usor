-- One call for every portal request. The two statements share a transaction, so a session that has
-- ended, which current_participations() refuses, accepts nothing either.
create function public.resolve_participations()
returns table (
  participant_id uuid,
  organization_id uuid,
  organization_name text,
  client_id uuid,
  client_name text,
  kind public.participant_kind,
  employee_id uuid,
  full_name text,
  notice_version text,
  language text,
  access public.access_level
)
language plpgsql
volatile
set search_path = ''
as $$
begin
  perform public.accept_participant_invitations();
  return query select * from public.current_participations();
end;
$$;

revoke all on function public.resolve_participations() from public, anon;
grant execute on function public.resolve_participations() to authenticated, service_role;

-- Both document sets from one pass over the view, for an organization or for one of its clients.
create function public.documents_behind_counts(p_organization_id uuid, p_client_id uuid default null)
returns table (occupational_safety integer, fire_safety integer)
language sql
stable
set search_path = ''
as $$
  select
    (count(*) filter (where b.type_key not like 'fire\_%'))::integer,
    (count(*) filter (where b.type_key like 'fire\_%'))::integer
  from public.documents_behind b
  where b.organization_id = p_organization_id
    and (p_client_id is null or b.client_id = p_client_id);
$$;

revoke all on function public.documents_behind_counts(uuid, uuid) from public, anon;
grant execute on function public.documents_behind_counts(uuid, uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
