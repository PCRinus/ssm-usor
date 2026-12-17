alter table public.client_evacuation_plans
  add column pdf_sha256 text check (pdf_sha256 ~ '^[0-9a-f]{64}$');

revoke insert, update, delete, truncate on public.client_evacuation_plans from authenticated, service_role;
revoke insert (id, organization_id, client_id, workplace_id, scene, pdf_path),
  update (scene, pdf_path) on public.client_evacuation_plans from authenticated;
drop policy "members manage their organization's evacuation plans" on public.client_evacuation_plans;
create policy "members read their organization's evacuation plans" on public.client_evacuation_plans
  for select to authenticated using (organization_id = (select public.current_organization_id()));

drop policy "members upload evacuation posters at active fixed workplaces" on storage.objects;
drop policy "members remove discarded evacuation posters" on storage.objects;
alter policy "members read their evacuation posters" on storage.objects using (
  bucket_id = 'documents' and split_part(name, '/', 3) = 'evacuation-plans'
  and exists (select from public.client_evacuation_plans p where p.pdf_path = storage.objects.name)
);

drop trigger check_evacuation_plan on public.client_evacuation_plans;
drop function private.check_evacuation_plan();

-- The editor chooses the UUID before its first save. A delayed create must never
-- resurrect a deleted plan or restart its revision sequence, even without recording.
create table private.deleted_evacuation_plans (id uuid primary key);
revoke all on private.deleted_evacuation_plans from public, anon, authenticated, service_role;

create function private.lock_evacuation_workplace(org uuid, client uuid, workplace uuid)
returns void language plpgsql set search_path = '' as $$
begin
  perform from public.clients c join public.client_workplaces w on w.client_id = c.id
  where c.id = client and c.organization_id = org and c.stage = 'client' and c.archived_at is null
    and w.id = workplace and w.organization_id = org
    and w.archived_at is null and w.office_has_activity and w.kind = 'fixed_space'
  for share of c, w;
  if not found then raise sqlstate 'EVP01'; end if;
end;
$$;

create function private.guard_evacuation_upload()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role') in ('anon','authenticated') then raise insufficient_privilege; end if;
  perform private.lock_evacuation_workplace(split_part(new.name, '/', 1)::uuid,
    split_part(new.name, '/', 2)::uuid, split_part(new.name, '/', 4)::uuid);
  if exists (select from private.file_backup_versions where bucket = 'documents' and path = new.name)
  then raise sqlstate 'EVP02'; end if;
  return new;
end;
$$;

create trigger guard_evacuation_upload before insert on storage.objects
  for each row when (new.bucket_id = 'documents' and split_part(new.name, '/', 3) = 'evacuation-plans')
  execute function private.guard_evacuation_upload();

create trigger keep_evacuation_source before delete or update of name, bucket_id, version, metadata on storage.objects
  for each row when (old.bucket_id = 'documents' and split_part(old.name, '/', 3) = 'evacuation-plans')
  execute function private.keep_document_source();

create function private.lock_evacuation_plan(
  org uuid, client uuid, workplace uuid, plan_id uuid, member uuid, expected_version integer, expected_path text
) returns void language plpgsql set search_path = '' as $$
declare
  actor record;
begin
  select * into actor from audit.current_actor();
  if actor.actor_id is null or coalesce(actor.impersonating_user_id, actor.actor_id) is distinct from member
    or not exists (
      select from public.organization_members where organization_id = org and user_id = member for share
    )
  then raise insufficient_privilege; end if;
  perform private.lock_evacuation_workplace(org, client, workplace);
  if expected_version = 0 and expected_path is null then return; end if;
  perform from public.client_evacuation_plans
  where id = plan_id and organization_id = org and client_id = client and workplace_id = workplace
    and version = expected_version and pdf_path = expected_path for update;
  if not found then raise sqlstate 'EVP01'; end if;
end;
$$;

create function private.retire_evacuation_plan()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    insert into private.deleted_evacuation_plans values (old.id);
    -- A workplace cascade has no plan RPC to request removal.
    if pg_trigger_depth() > 1 then
      perform private.removable_document_path(old.organization_id, old.pdf_path);
    end if;
  end if;
  insert into private.file_backup_retirements (version_id, reason, retired_at)
  select v.version_id, case when tg_op = 'DELETE' then 'deleted' else 'replaced' end, clock_timestamp()
  from private.file_backup_versions v
  where v.organization_id = old.organization_id and v.file_role = 'evacuation-plan'
    and v.source_id = old.id::text and v.revision = old.version and v.path = old.pdf_path
    and exists (select from private.file_backup_deployment)
  on conflict do nothing;
  return coalesce(new, old);
end;
$$;

create trigger retire_evacuation_plan before update of pdf_path or delete on public.client_evacuation_plans
  for each row execute function private.retire_evacuation_plan();

create function public.publish_evacuation_plan(
  p_organization_id uuid, p_client_id uuid, p_workplace_id uuid, p_plan_id uuid, p_member_id uuid,
  p_expected_version integer, p_scene jsonb, p_file jsonb, p_expected_path text default null
) returns table (version integer, updated_at timestamptz, backup_version_id uuid, remove_path text)
language plpgsql security definer set search_path = '' as $$
declare
  candidate text := p_file ->> 'path';
  object_id uuid := (p_file ->> 'id')::uuid;
  bytes integer := (p_file ->> 'size')::integer;
  digest text := p_file ->> 'sha256';
begin
  perform private.lock_evacuation_plan(p_organization_id, p_client_id, p_workplace_id, p_plan_id,
    p_member_id, p_expected_version, p_expected_path);
  perform from storage.objects o where o.bucket_id = 'documents' and o.name = candidate and o.id = object_id
    and o.metadata ->> 'mimetype' = 'application/pdf' and o.metadata ->> 'size' = bytes::text
    and bytes between 1 and 6000000 and digest ~ '^[0-9a-f]{64}$' for share;
  if not found or candidate = p_expected_path
    or exists (select from private.file_backup_versions where bucket = 'documents' and path = candidate)
  then raise sqlstate 'EVP02'; end if;

  if p_expected_version = 0 then
    insert into public.client_evacuation_plans as p (
      id, organization_id, client_id, workplace_id, scene, pdf_path, pdf_sha256
    ) values (
      p_plan_id, p_organization_id, p_client_id, p_workplace_id, p_scene, candidate, digest
    ) on conflict (id) do nothing returning p.version, p.updated_at into version, updated_at;
    -- The primary key insert may have waited for a concurrent deletion.
    if not found or exists (select from private.deleted_evacuation_plans where id = p_plan_id)
    then raise sqlstate 'EVP01'; end if;
  else
    update public.client_evacuation_plans p set scene = p_scene, pdf_path = candidate, pdf_sha256 = digest,
      version = p.version + 1, updated_at = clock_timestamp()
    where p.id = p_plan_id returning p.version, p.updated_at into version, updated_at;
    remove_path := private.removable_document_path(p_organization_id, p_expected_path);
  end if;
  backup_version_id := private.register_file_backup(p_organization_id, 'evacuation-plan', p_plan_id::text,
    version, candidate, digest, bytes, 'application/pdf');
  return next;
end;
$$;

create function public.remove_evacuation_plan(
  p_organization_id uuid, p_client_id uuid, p_workplace_id uuid, p_plan_id uuid, p_member_id uuid,
  p_expected_version integer, p_expected_path text
) returns table (remove_path text)
language plpgsql security definer set search_path = '' as $$
begin
  if p_expected_version = 0 then raise sqlstate 'EVP01'; end if;
  perform private.lock_evacuation_plan(p_organization_id, p_client_id, p_workplace_id, p_plan_id,
    p_member_id, p_expected_version, p_expected_path);
  delete from public.client_evacuation_plans where id = p_plan_id;
  remove_path := private.removable_document_path(p_organization_id, p_expected_path);
  return next;
end;
$$;

revoke all on function private.lock_evacuation_workplace, private.guard_evacuation_upload,
  private.lock_evacuation_plan, private.retire_evacuation_plan, public.publish_evacuation_plan,
  public.remove_evacuation_plan from public, anon, authenticated, service_role;
grant execute on function public.publish_evacuation_plan, public.remove_evacuation_plan to service_role;
