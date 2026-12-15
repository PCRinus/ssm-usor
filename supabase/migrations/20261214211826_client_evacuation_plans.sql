create table public.client_evacuation_plans (
  id uuid primary key,
  organization_id uuid not null,
  client_id uuid not null,
  workplace_id uuid not null,
  scene jsonb not null check (
    jsonb_typeof(scene) = 'object' and scene @> '{"version": 1}'::jsonb
    and jsonb_typeof(scene #> '{meta,levelTitle}') = 'string'
  ),
  level_title text generated always as (scene #>> '{meta,levelTitle}') stored not null,
  paper_format text generated always as (scene #>> '{meta,paperFormat}') stored not null
    check (paper_format in ('A3', 'A4', 'A4_landscape')),
  posting_points integer generated always as (jsonb_array_length(scene -> 'postingPoints')) stored not null,
  pdf_path text not null unique,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint evacuation_plan_client_in_organization foreign key (client_id, organization_id)
    references public.clients (id, organization_id) on delete restrict,
  constraint evacuation_plan_workplace_of_client foreign key (workplace_id, client_id)
    references public.client_workplaces (id, client_id) on delete cascade,
  constraint evacuation_plan_pdf_of_plan check (
    pdf_path ~ ('^' || organization_id || '/' || client_id || '/evacuation-plans/' || workplace_id || '/' || id
      || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$')
  )
);

create index evacuation_plans_by_organization on public.client_evacuation_plans (organization_id, updated_at desc, id);
create index evacuation_plans_by_client on public.client_evacuation_plans (client_id, updated_at desc, id);
create index evacuation_plans_by_workplace on public.client_evacuation_plans (workplace_id);

alter table public.client_evacuation_plans enable row level security;
revoke all on public.client_evacuation_plans from anon, authenticated;
grant select, delete on public.client_evacuation_plans to authenticated;
grant insert (id, organization_id, client_id, workplace_id, scene, pdf_path),
  update (scene, pdf_path) on public.client_evacuation_plans to authenticated;

create policy "members manage their organization's evacuation plans"
  on public.client_evacuation_plans for all to authenticated
  using (organization_id = (select public.current_organization_id()))
  with check (organization_id = (select public.current_organization_id()));

create function private.check_evacuation_plan()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Permanent client deletion cascades through the workplace after it has gone.
  if tg_op = 'DELETE' and auth.uid() is null then
    return old;
  end if;

  -- Hold both rows until commit so an archive or change of workplace cannot pass the check mid-save.
  perform 1 from public.client_workplaces w join public.clients c on c.id = w.client_id
  where w.id = coalesce(new.workplace_id, old.workplace_id)
    and w.client_id = coalesce(new.client_id, old.client_id)
    and w.organization_id = coalesce(new.organization_id, old.organization_id)
    and c.stage = 'client' and c.archived_at is null
    and w.archived_at is null and w.office_has_activity and w.kind = 'fixed_space'
  for share of c, w;
  if not found then
    raise exception 'An active fixed workplace is required.' using errcode = 'EVP01';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;

  if new.pdf_path = old.pdf_path or not exists (
    select 1 from storage.objects o where o.bucket_id = 'documents' and o.name = new.pdf_path
  ) then
    raise exception 'A fresh evacuation PDF is required.' using errcode = 'EVP02';
  end if;
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

revoke all on function private.check_evacuation_plan() from public, anon, authenticated;
create trigger check_evacuation_plan before insert or update or delete on public.client_evacuation_plans
  for each row execute function private.check_evacuation_plan();

-- Storage needs SELECT on an unreferenced upload too, both to finish uploading and to remove it.
create policy "members read their evacuation posters" on storage.objects for select to authenticated
  using (
    bucket_id = 'documents' and split_part(name, '/', 1) = (select public.current_organization_id())::text
    and split_part(name, '/', 3) = 'evacuation-plans'
  );

create policy "members upload evacuation posters at active fixed workplaces"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'documents' and split_part(name, '/', 1) = (select public.current_organization_id())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/evacuation-plans/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'
    and exists (
      select 1 from public.client_workplaces w join public.clients c on c.id = w.client_id
      where c.id::text = split_part(storage.objects.name, '/', 2)
        and w.id::text = split_part(storage.objects.name, '/', 4)
        and c.stage = 'client' and c.archived_at is null
        and w.archived_at is null and w.office_has_activity and w.kind = 'fixed_space'
    )
  );

create policy "members remove discarded evacuation posters" on storage.objects for delete to authenticated
  using (
    bucket_id = 'documents' and split_part(name, '/', 1) = (select public.current_organization_id())::text
    and split_part(name, '/', 3) = 'evacuation-plans'
    and not exists (select 1 from public.client_evacuation_plans p where p.pdf_path = storage.objects.name)
  );
