-- Generating again numbers a decision whose drafts were deleted from the number asked then; once a
-- document has a revision its number is on paper and stays.

-- A policy that read document_revisions itself would run that table's policy, which reads this one.
create function public.document_has_revision(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.document_revisions r
    where r.document_id = p_document_id
      and r.organization_id = (select public.current_organization_id())
  );
$$;

revoke all on function public.document_has_revision(uuid) from public, anon;
grant execute on function public.document_has_revision(uuid) to authenticated, service_role;

revoke update on public.client_documents from authenticated;
grant update (decision_number) on public.client_documents to authenticated;

create policy "members renumber their documents without a revision"
  on public.client_documents for update to authenticated
  using (
    (organization_id = (select public.current_organization_id()))
    and ((not owners_only) or (select public.is_organization_owner()))
    and (work_accident_case_id is null)
    and (not public.document_has_revision(id))
  )
  with check (organization_id = (select public.current_organization_id()));
