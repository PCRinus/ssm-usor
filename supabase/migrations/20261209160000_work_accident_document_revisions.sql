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
  if tg_op = 'DELETE' and (pg_trigger_depth() > 1 or (select auth.uid()) is null) then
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
  if tg_op = 'DELETE' and (pg_trigger_depth() > 1 or (select auth.uid()) is null) then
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

create table public.work_accident_sending_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  client_id uuid not null,
  case_id uuid not null,
  sending_id uuid not null,
  revision_id uuid not null references public.document_revisions (id) on delete cascade,
  constraint work_accident_sending_documents_case foreign key (case_id, client_id, organization_id)
    references public.work_accident_cases (id, client_id, organization_id) on delete cascade,
  constraint work_accident_sending_documents_sending foreign key (sending_id, case_id)
    references public.work_accident_sendings (id, case_id) on delete cascade,
  unique (sending_id, revision_id)
);
create index work_accident_sending_documents_case_idx on public.work_accident_sending_documents (case_id);
create index work_accident_sending_documents_revision_idx on public.work_accident_sending_documents (revision_id);

alter table public.work_accident_sending_documents enable row level security;
revoke all on public.work_accident_sending_documents from public, anon, authenticated;
grant select, insert on public.work_accident_sending_documents to authenticated;
grant all on public.work_accident_sending_documents to service_role;
create policy members_read on public.work_accident_sending_documents for select to authenticated
  using (organization_id = (select public.current_organization_id()));
create policy members_insert on public.work_accident_sending_documents for insert to authenticated
  with check (organization_id = (select public.current_organization_id()));

create function private.check_work_accident_sending_revision()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from public.document_revisions r
    join public.client_documents d on d.id = r.document_id
    where r.id = new.revision_id and r.status in ('issued', 'superseded')
      and d.work_accident_case_id = new.case_id
      and d.client_id = new.client_id and d.organization_id = new.organization_id
  ) then
    raise exception 'work_accident_revision_unavailable' using errcode = 'WAC06';
  end if;
  return new;
end;
$$;
revoke all on function private.check_work_accident_sending_revision() from public, anon, authenticated;

create trigger archived_client before insert or update or delete on public.work_accident_sending_documents
  for each row when (pg_trigger_depth() = 0) execute function public.protect_rows_of_archived_client();
create trigger touch_open_case before insert or update or delete on public.work_accident_sending_documents
  for each row when (pg_trigger_depth() = 0) execute function public.touch_open_work_accident();
create trigger verify_revision before insert or update on public.work_accident_sending_documents
  for each row execute function private.check_work_accident_sending_revision();
create trigger audit_insert after insert on public.work_accident_sending_documents
  referencing new table as new_rows for each statement execute function audit.record_changes('id');
create trigger audit_update after update on public.work_accident_sending_documents
  referencing old table as old_rows new table as new_rows for each statement execute function audit.record_changes('id');
create trigger audit_delete after delete on public.work_accident_sending_documents
  referencing old table as old_rows for each statement execute function audit.record_changes('id');

create function public.add_work_accident_sending(
  p_client_id uuid, p_case_id uuid, p_expected_updated_at timestamptz, p_sending jsonb,
  p_evidence_file_ids uuid[], p_document_revision_ids uuid[]
)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_sending_id uuid;
begin
  v_sending_id := public.add_work_accident_sending(
    p_client_id, p_case_id, p_expected_updated_at, p_sending, p_evidence_file_ids
  );
  insert into public.work_accident_sending_documents (organization_id, client_id, case_id, sending_id, revision_id)
  select distinct s.organization_id, s.client_id, s.case_id, s.id, r.id
  from public.work_accident_sendings s
  cross join unnest(p_document_revision_ids) as r(id)
  where s.id = v_sending_id;
  return v_sending_id;
end;
$$;
revoke all on function public.add_work_accident_sending(uuid, uuid, timestamptz, jsonb, uuid[], uuid[]) from public, anon;
grant execute on function public.add_work_accident_sending(uuid, uuid, timestamptz, jsonb, uuid[], uuid[])
  to authenticated, service_role;

create function public.work_accident_training_sheet_copies(p_case_id uuid)
returns table (employee_id uuid, sequence smallint, version integer, issued_at timestamptz, storage_path text)
language sql stable security definer set search_path = '' as $$
  with eligible as (
    select s.*, cutoff.ends_at
    from public.work_accident_cases a
    join public.work_accident_victims v on v.case_id = a.id
    join public.signed_sheets s on s.employee_id = v.employee_id and s.client_id = a.client_id
    cross join lateral (
      select (((a.occurred_at at time zone 'Europe/Bucharest')::date + 1)::timestamp
        at time zone 'Europe/Bucharest') as ends_at
    ) cutoff
    where a.id = p_case_id and a.deleting_at is null
      and a.organization_id = (select public.current_organization_id())
      and s.domain = 'ssm' and s.certified_at < cutoff.ends_at
  )
  select distinct s.employee_id, s.sequence, h.version, h.issued_at, o.name
  from eligible s
  cross join lateral (
    select (e.details -> 'version' ->> 1)::integer as version, e.occurred_at as issued_at
    from audit.events e
    where e.table_name = 'signed_sheets' and e.row_id = s.id
      and e.organization_id = s.organization_id and e.occurred_at < s.ends_at
      and e.details -> 'version' ->> 1 is not null
    order by e.occurred_at desc, e.id desc
    limit 1
  ) h
  cross join lateral (
    select min(f.name) as name
    from storage.objects f
    where f.bucket_id = 'documents'
      and f.created_at <= h.issued_at
      and (
        (h.version = s.version and f.name = s.storage_path)
        or (h.version < s.version and (
          f.name like s.organization_id::text || '/signed-sheets/' || s.client_id::text || '/'
            || s.employee_id::text || '/ssm-' || s.sequence::text || '/v' || h.version::text || '-%.pdf'
          or f.name like 'signed-sheets/' || s.client_id::text || '/'
            || s.employee_id::text || '/ssm-' || s.sequence::text || '/v' || h.version::text || '-%.pdf'
        ))
      )
    having count(*) = 1
  ) o
  order by s.employee_id, s.sequence;
$$;
revoke all on function public.work_accident_training_sheet_copies(uuid) from public, anon;
grant execute on function public.work_accident_training_sheet_copies(uuid) to authenticated;

create function public.issue_work_accident_dossier(p_revision_id uuid, p_pdf_sha256 text)
returns void language sql set search_path = '' as $$
  select public.issue_document_revision(p_revision_id, null, (
    select r.pdf_path from public.document_revisions r
    where r.id = p_revision_id and r.docx_path is null
  ), p_pdf_sha256);
$$;
revoke all on function public.issue_work_accident_dossier(uuid, text) from public, anon;
grant execute on function public.issue_work_accident_dossier(uuid, text) to authenticated;

-- A save or issue spans Storage and Postgres requests, so their transaction locks cannot cover it.
create table private.work_accident_document_writes (
  document_id uuid primary key references public.client_documents (id) on delete cascade,
  token uuid not null,
  expires_at timestamptz not null
);
revoke all on private.work_accident_document_writes from public, anon, authenticated;

create function public.lock_work_accident_document(p_document_id uuid, p_token uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_case_id uuid;
  v_client_id uuid;
begin
  select d.work_accident_case_id, d.client_id into v_case_id, v_client_id
  from public.client_documents d
  where d.id = p_document_id and public.can_access_document(d.id);
  if v_case_id is null then raise no_data_found; end if;
  perform public.refuse_archived_client(v_client_id);
  if not private.work_accident_accepts_document_writes(v_case_id) then
    raise exception 'work_accident_closed' using errcode = 'WAC01';
  end if;
  insert into private.work_accident_document_writes as w (document_id, token, expires_at)
  values (p_document_id, p_token, clock_timestamp() + interval '5 minutes')
  on conflict (document_id) do update set token = excluded.token, expires_at = excluded.expires_at
  where w.expires_at <= clock_timestamp();
  return found;
end;
$$;

create function public.unlock_work_accident_document(p_document_id uuid, p_token uuid)
returns void language sql security definer set search_path = '' as $$
  delete from private.work_accident_document_writes w
  where w.document_id = p_document_id and w.token = p_token
    and public.can_access_document(w.document_id);
$$;
revoke all on function public.lock_work_accident_document(uuid, uuid),
  public.unlock_work_accident_document(uuid, uuid) from public, anon;
grant execute on function public.lock_work_accident_document(uuid, uuid),
  public.unlock_work_accident_document(uuid, uuid) to authenticated;

create function public.work_accident_dossier_signature_details(p_case_id uuid)
returns table (
  statement_id uuid, party text, signer_name text, channel text, signed_at timestamptz, certificate_serial text
)
language plpgsql stable set search_path = '' as $$
begin
  -- Statement signing can be deployed after the case document routes in the feature stack.
  if to_regclass('public.work_accident_statement_signatures') is null then return; end if;
  return query
    select sig.statement_id, sig.party, sig.signer_name, sig.channel, sig.signed_at, sig.certificate_serial
    from public.work_accident_statement_signatures sig
    join public.work_accident_statements s on s.id = sig.statement_id and s.case_id = sig.case_id
    where sig.case_id = p_case_id and s.state = 'in_dossier'
      and s.organization_id = (select public.current_organization_id())
    order by sig.signed_at, sig.id;
end;
$$;
revoke all on function public.work_accident_dossier_signature_details(uuid) from public, anon;
grant execute on function public.work_accident_dossier_signature_details(uuid) to authenticated;
