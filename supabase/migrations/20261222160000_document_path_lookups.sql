-- The storage policies ask these two functions about one file at a time, and each compared the path
-- with every revision of every organization. The path now picks the few revisions it could belong
-- to, through the unique indexes; the rules themselves are the same.

-- Every revision the rules below could accept for the path, and possibly others: they decide.
-- The stored paths are looked up, not the document named in the path, because an inserted path only
-- has to start with the organization.
create function private.document_revisions_near_path(p_path text)
returns setof uuid language sql stable rows 5 set search_path = '' as $$
  with stored as (
    select array_remove(array[
      p_path,
      case when p_path like '%.pdf' then left(p_path, -4) || '.docx' end,
      case when p_path like '%.signed.pdf' then left(p_path, -11) || '.docx' end,
      case when p_path like '%.signed.pdf' then left(p_path, -11) || '.pdf' end
    ], null) as paths
  )
  select r.id from public.document_revisions r where r.docx_path = any ((select paths from stored)::text[])
  union
  select r.id from public.document_revisions r where r.pdf_path = any ((select paths from stored)::text[])
  union
  select r.id from public.document_revisions r
  where r.status = 'draft'
    and r.document_id = (
      case when pg_input_is_valid(split_part(p_path, '/', 3), 'uuid')
        then split_part(p_path, '/', 3)::uuid end
    );
$$;

revoke all on function private.document_revisions_near_path(text) from public, anon, authenticated;

create or replace function public.is_readable_document_path(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.document_revisions r
    join public.client_documents d on d.id = r.document_id
    where r.id = any (array(select private.document_revisions_near_path(p_path)))
    and (
      r.docx_path = p_path
      or r.pdf_path = p_path
      or regexp_replace(r.docx_path, '\.docx$', '.pdf') = p_path
      or regexp_replace(coalesce(r.docx_path, r.pdf_path), '\.(docx|pdf)$', '.signed.pdf') = p_path
      or (
        r.status = 'draft'
        and d.work_accident_case_id is null
        and p_path ~ (
          '^' || r.organization_id::text || '/' || d.client_id::text || '/' || d.id::text
          || '/' || r.revision::text || '(-[0-9a-f-]{36})?\.docx$'
        )
      )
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
    where r.id = any (array(select private.document_revisions_near_path(p_path)))
      and (
        r.docx_path = p_path
        or r.pdf_path = p_path
        or regexp_replace(r.docx_path, '\.docx$', '.pdf') = p_path
        or (
          d.work_accident_case_id is null
          and p_path ~ (
            '^' || r.organization_id::text || '/' || d.client_id::text || '/' || d.id::text
            || '/' || r.revision::text || '(-[0-9a-f-]{36})?\.docx$'
          )
        )
      )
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
