alter table public.document_revisions
  alter column docx_path drop not null,
  drop constraint document_revisions_issued_has_hash,
  drop constraint document_revisions_pdf_only_when_issued,
  add constraint document_revisions_issue_state
    check ((status = 'draft') = (issued_at is null)),
  add constraint document_revisions_file_and_hashes check (
    (
      docx_path is not null
      and (status = 'draft' or docx_sha256 is not null)
      and (pdf_path is null) = (pdf_sha256 is null)
      and (status <> 'draft' or pdf_path is null)
    ) or (
      docx_path is null
      and docx_sha256 is null
      and pdf_path is not null
      and (status = 'draft') = (pdf_sha256 is null)
      and template_version_id is null
    )
  );

comment on column public.document_revisions.pdf_path is
  'The numbered dossier PDF in every revision, or the PDF made when a Word revision was issued.';

create function private.work_accident_accepts_document_writes(p_case_id uuid)
returns boolean language sql set search_path = '' as $$
  select p_case_id is null or exists (
    select 1 from public.work_accident_cases
    where id = p_case_id and ending = 'none' and deleting_at is null
    for share
  );
$$;
revoke all on function private.work_accident_accepts_document_writes(uuid)
  from public, anon, authenticated;

create or replace function public.protect_work_accident_document_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.work_accident_accepts_document_writes(new.work_accident_case_id) then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  return new;
end;
$$;

create function private.protect_work_accident_document_revision()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_document public.client_documents;
  v_file_base text;
begin
  -- Case deletion removes the revision history after it has emptied the case's storage.
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;

  select * into v_document from public.client_documents
  where id = coalesce(old.document_id, new.document_id);
  if not private.work_accident_accepts_document_writes(v_document.work_accident_case_id) then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;

  if (new.docx_path is null) <> (v_document.type_key = 'accident_dossier') then
    raise exception 'Only a numbered dossier has a PDF as its source file.' using errcode = '23514';
  end if;
  if v_document.work_accident_case_id is not null then
    v_file_base := v_document.organization_id::text || '/' || v_document.client_id::text
      || '/' || v_document.id::text || '/' || new.revision::text;
    if v_document.type_key = 'accident_dossier' and new.pdf_path is distinct from v_file_base || '.pdf'
      or v_document.type_key <> 'accident_dossier' and new.docx_path is distinct from v_file_base || '.docx'
    then
      raise exception 'The file does not belong to this accident document revision.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.protect_work_accident_document_revision()
  from public, anon, authenticated;

create trigger document_revisions_protect_work_accident
  before insert or update or delete on public.document_revisions
  for each row execute function private.protect_work_accident_document_revision();

create function private.protect_work_accident_signed_copy()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  if not private.work_accident_accepts_document_writes((
    select d.work_accident_case_id from public.client_documents d
    where d.id = coalesce(old.document_id, new.document_id)
  )) then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function private.protect_work_accident_signed_copy()
  from public, anon, authenticated;

create trigger document_signed_copies_protect_work_accident
  before insert or update or delete on public.document_signed_copies
  for each row execute function private.protect_work_accident_signed_copy();

create or replace function public.check_signed_copy()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_revision public.document_revisions;
begin
  select * into v_revision from public.document_revisions r where r.id = new.revision_id;
  if v_revision.document_id is distinct from new.document_id
    or v_revision.organization_id is distinct from new.organization_id then
    raise exception 'The signed copy does not belong to that document.' using errcode = '23514';
  end if;
  if v_revision.status = 'draft' then
    raise exception 'A draft has no signed copy.' using errcode = 'DOC04';
  end if;
  if new.storage_path is distinct from
    regexp_replace(coalesce(v_revision.docx_path, v_revision.pdf_path), '\.(docx|pdf)$', '.signed.pdf')
  then
    raise exception 'The signed copy lives beside the file of its revision.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function public.is_readable_document_path(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.document_revisions r
    where (
      r.docx_path = p_path
      or r.pdf_path = p_path
      or regexp_replace(r.docx_path, '\.docx$', '.pdf') = p_path
      or regexp_replace(coalesce(r.docx_path, r.pdf_path), '\.(docx|pdf)$', '.signed.pdf') = p_path
    )
    and public.can_access_document(r.document_id)
  );
$$;

create or replace function public.is_draft_document_path(p_path text)
returns boolean language sql volatile security definer set search_path = '' as $$
  select exists (
    select 1
    from public.document_revisions r
    join public.client_documents d on d.id = r.document_id
    join public.clients c on c.id = d.client_id
    where (r.docx_path = p_path or r.pdf_path = p_path or regexp_replace(r.docx_path, '\.docx$', '.pdf') = p_path)
      and r.status = 'draft'
      and r.organization_id = public.current_organization_id()
      and c.archived_at is null
      and (c.stage <> 'lead' or public.organization_has_offers(c.organization_id))
      and public.can_access_document(d.id)
      and private.work_accident_accepts_document_writes(d.work_accident_case_id)
      and not exists (
        select 1 from public.document_revisions dossier
        where dossier.pdf_path = p_path and dossier.docx_path is null and dossier.id <> r.id
      )
    for share of r
  );
$$;

create or replace function public.is_signed_copy_path(p_path text)
returns boolean language sql volatile security definer set search_path = '' as $$
  select exists (
    select 1
    from public.document_signed_copies s
    join public.client_documents d on d.id = s.document_id
    join public.clients c on c.id = d.client_id
    where s.storage_path = p_path
      and s.organization_id = public.current_organization_id()
      and c.archived_at is null
      and public.can_access_document(s.document_id)
      and private.work_accident_accepts_document_writes(d.work_accident_case_id)
  );
$$;
