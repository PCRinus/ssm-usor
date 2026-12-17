-- An issued revision is immutable and the copy itself can be deleted.
create table public.document_signed_copy_counts (
  revision_id uuid primary key references public.document_revisions (id) on delete cascade,
  attachments integer not null check (attachments > 0)
);
alter table public.document_signed_copy_counts enable row level security;
revoke all on public.document_signed_copy_counts from public, anon, authenticated, service_role;
grant select on public.document_signed_copy_counts to authenticated, service_role;
create policy "read counts of visible revisions" on public.document_signed_copy_counts
  for select to authenticated using (exists (
    select from public.document_revisions r where r.id = revision_id
  ));

revoke insert, update, delete, truncate on public.document_signed_copies from authenticated, service_role;
drop policy "members attach signed copies to documents they can read" on public.document_signed_copies;
drop policy "members replace signed copies of documents they can read" on public.document_signed_copies;
drop policy "members remove signed copies of documents they can read" on public.document_signed_copies;
drop policy "members upload the signed copies they recorded" on storage.objects;
drop policy "members replace the signed copies they recorded" on storage.objects;
drop policy "members delete the signed copies they recorded" on storage.objects;
drop function public.is_signed_copy_path(text);

create or replace function public.is_readable_document_path(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.document_revisions r
    where (r.docx_path = p_path or r.pdf_path = p_path) and public.can_access_document(r.document_id)
  ) or exists (
    select from public.document_signed_copies s
    where s.storage_path = p_path and public.can_access_document(s.document_id)
  );
$$;

create trigger guard_signed_copy_upload before insert on storage.objects
  for each row when (new.bucket_id = 'documents'
    and new.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9]+-[0-9a-f]{32}\.signed\.pdf$')
  execute function private.guard_document_upload();

create trigger keep_signed_copy_source before delete or update of name, bucket_id, version, metadata on storage.objects
  for each row when (old.bucket_id = 'documents' and old.name ~ '\.signed\.pdf$')
  execute function private.keep_document_source();

create or replace function public.check_signed_copy()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.revision_id, new.document_id, new.organization_id, new.storage_path)
    is not distinct from (old.revision_id, old.document_id, old.organization_id, old.storage_path)
  then return new; end if;
  if not exists (
    select from public.document_revisions r join public.client_documents d on d.id = r.document_id
    where r.id = new.revision_id and r.document_id = new.document_id and r.organization_id = new.organization_id
      and r.status = 'issued'
      and new.storage_path ~ ('^' || d.organization_id || '/' || d.client_id || '/' || d.id || '/'
        || r.revision || '-[0-9a-f]{32}\.signed\.pdf$')
  ) then raise exception 'invalid_signed_copy' using errcode = '23514'; end if;
  return new;
end;
$$;

create function private.lock_signed_copy(
  target_revision uuid, member uuid, expected_path text, expected_confirmed boolean,
  send_id uuid default null, token_hash text default null, attempt integer default null
) returns public.document_signed_copies
language plpgsql set search_path = '' as $$
declare
  doc uuid := (select document_id from public.document_revisions where id = target_revision);
  d public.client_documents;
  previous public.document_signed_copies;
  expires timestamptz;
  client uuid;
begin
  if member is not null then
    d := private.lock_revision_document(doc, member);
  else
    if (select actor_id from audit.current_actor()) is not null then raise insufficient_privilege; end if;
    -- ADR 029 keeps public returns open after a downgrade, including for leads.
    select c.id into client from public.clients c join public.client_documents cd on cd.client_id = c.id
    where cd.id = doc and c.archived_at is null and c.organization_id = cd.organization_id
    for share of c;
    if not found then raise sqlstate 'DOC02'; end if;
    select * into d from public.client_documents
    where id = doc and client_id = client and type_key = 'service_contract' and work_accident_case_id is null for update;
    if not found then raise sqlstate 'DOC02'; end if;
  end if;
  perform from public.document_revisions r where r.id = target_revision and r.document_id = d.id
    and r.organization_id = d.organization_id and r.status = 'issued' for update;
  if not found then raise sqlstate 'DOC02'; end if;
  select * into previous from public.document_signed_copies where revision_id = target_revision for update;
  if previous.storage_path is distinct from expected_path
    or (previous.confirmed_at is not null) is distinct from expected_confirmed
  then raise sqlstate 'DOC02'; end if;
  if member is null then
    select s.return_expires_at into expires from public.service_contract_sends s
    where s.id = send_id and s.revision_id = target_revision and s.document_id = d.id
      and s.organization_id = d.organization_id and s.token_hash = lock_signed_copy.token_hash
      and s.return_uploads = attempt and attempt between 1 and 20 for update;
    if not found or expires is null or expires <= clock_timestamp() or previous.confirmed_at is not null
    then raise sqlstate 'DOC02'; end if;
  end if;
  return previous;
end;
$$;

create function private.retire_signed_copy(previous public.document_signed_copies, reason text)
returns text language plpgsql set search_path = '' as $$
begin
  insert into private.file_backup_retirements (version_id, reason, retired_at)
  select v.version_id, reason, clock_timestamp()
  from private.file_backup_versions v
  join public.document_signed_copy_counts c on c.revision_id = previous.revision_id
  where v.organization_id = previous.organization_id and v.source_id = previous.revision_id::text
    and v.file_role = 'signed-copy' and v.revision = c.attachments and v.path = previous.storage_path
    and exists (select from private.file_backup_deployment)
  on conflict do nothing;
  return private.removable_document_path(previous.organization_id, previous.storage_path);
end;
$$;

create function public.publish_document_signed_copy(
  p_revision_id uuid, p_expected_count integer, p_expected_confirmed boolean, p_file jsonb,
  p_expected_path text default null, p_member_id uuid default null,
  p_send_id uuid default null, p_token_hash text default null, p_attempt integer default null
) returns table (uploaded_at timestamptz, backup_version_id uuid, remove_path text)
language plpgsql security definer set search_path = '' as $$
declare
  previous public.document_signed_copies;
  r public.document_revisions;
  actor uuid := (select actor_id from audit.current_actor());
  candidate text := p_file ->> 'path';
  object_id uuid := (p_file ->> 'id')::uuid;
  bytes integer := (p_file ->> 'size')::integer;
  digest text := p_file ->> 'sha256';
  n integer;
begin
  previous := private.lock_signed_copy(p_revision_id, p_member_id, p_expected_path, p_expected_confirmed,
    p_send_id, p_token_hash, p_attempt);
  select * into r from public.document_revisions where id = p_revision_id;
  select attachments into n from public.document_signed_copy_counts where revision_id = r.id;
  if coalesce(n, 0) is distinct from p_expected_count then raise sqlstate 'DOC02'; end if;

  perform from storage.objects o where o.bucket_id = 'documents' and o.name = candidate and o.id = object_id
    and o.metadata ->> 'mimetype' = 'application/pdf' and o.metadata ->> 'size' = bytes::text
    and bytes between 1 and 15728640 and digest ~ '^[0-9a-f]{64}$' for share;
  if not found or candidate = previous.storage_path
    or exists (select from private.file_backup_versions where bucket = 'documents' and path = candidate)
  then raise exception 'invalid_signed_copy_file' using errcode = '23514'; end if;

  if previous.revision_id is not null then
    remove_path := private.retire_signed_copy(previous, 'replaced');
  end if;
  insert into public.document_signed_copy_counts as c (revision_id, attachments) values (r.id, 1)
    on conflict (revision_id) do update set attachments = c.attachments + 1 returning attachments into n;

  uploaded_at := clock_timestamp();
  insert into public.document_signed_copies (
    revision_id, organization_id, document_id, storage_path, sha256,
    source, uploaded_by, uploaded_at, confirmed_by, confirmed_at
  ) values (
    r.id, r.organization_id, r.document_id, candidate, digest,
    case when p_member_id is null then 'client' else 'owner' end, actor, uploaded_at,
    actor, case when p_member_id is not null then uploaded_at end
  ) on conflict (revision_id) do update set
    storage_path = excluded.storage_path, sha256 = excluded.sha256,
    source = excluded.source, uploaded_by = excluded.uploaded_by, uploaded_at = excluded.uploaded_at,
    confirmed_by = excluded.confirmed_by, confirmed_at = excluded.confirmed_at;

  backup_version_id := private.register_file_backup(r.organization_id, 'signed-copy', r.id::text, n,
    candidate, digest, bytes, 'application/pdf');
  return next;
end;
$$;

create function public.confirm_document_signed_copy(p_revision_id uuid, p_member_id uuid, p_expected_path text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_signed_copy(p_revision_id, p_member_id, p_expected_path, false);
  update public.document_signed_copies set confirmed_at = clock_timestamp(),
    confirmed_by = (select actor_id from audit.current_actor())
  where revision_id = p_revision_id and source = 'client' and storage_path = p_expected_path;
  if not found then raise sqlstate 'DOC02'; end if;
end;
$$;

create function public.remove_document_signed_copy(
  p_revision_id uuid, p_member_id uuid, p_expected_path text, p_expected_confirmed boolean
) returns table (remove_path text)
language plpgsql security definer set search_path = '' as $$
declare
  previous public.document_signed_copies;
begin
  previous := private.lock_signed_copy(p_revision_id, p_member_id, p_expected_path, p_expected_confirmed);
  if previous.revision_id is null then raise sqlstate 'DOC02'; end if;
  delete from public.document_signed_copies where revision_id = p_revision_id;
  remove_path := private.retire_signed_copy(previous, 'deleted');
  return next;
end;
$$;

revoke all on function private.lock_signed_copy, private.retire_signed_copy, public.publish_document_signed_copy,
  public.confirm_document_signed_copy, public.remove_document_signed_copy from public, anon, authenticated, service_role;
grant execute on function public.publish_document_signed_copy, public.confirm_document_signed_copy,
  public.remove_document_signed_copy to service_role;
