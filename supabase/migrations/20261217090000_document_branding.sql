-- The line "Document generat cu SSM Ușor · ssmusor.ro" in the footer of generated documents can be
-- switched off on Profesional (#653, docs/document-branding.md).

alter table public.organizations
  add column documents_show_branding boolean not null default true;

comment on column public.organizations.documents_show_branding is
  'What the owner chose for the SSM Ușor line in generated documents. A plan without the choice prints the line whatever this says: read prints_branding instead. Kept through a move to Start, so that the choice is back with Profesional.';

grant update (documents_show_branding) on table public.organizations to authenticated;

-- Follows offers: both are Profesional's, a trial's included. Anyone but a member of the
-- organization and the secret key gets the default, since a caller may pass a row it made up and
-- would otherwise learn the plan from the answer.
create function public.prints_branding(organization public.organizations)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select organization.documents_show_branding
    or not public.organization_has_offers(organization.id)
    or (
      (select auth.uid()) is not null
      and organization.id is distinct from (select public.current_organization_id())
    );
$$;

comment on function public.prints_branding(public.organizations) is
  'Whether the organization''s generated documents carry the SSM Ușor line.';

revoke all on function public.prints_branding(public.organizations) from public, anon;
grant execute on function public.prints_branding(public.organizations) to authenticated, service_role;
