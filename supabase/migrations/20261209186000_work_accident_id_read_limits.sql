begin;

alter table public.credit_entries
  add column id_read_statement_id uuid references public.work_accident_statements(id) on delete set null,
  add constraint credit_entries_id_read_statement check (id_read_statement_id is null or kind = 'id_read');

create index credit_entries_id_read_statement_idx on public.credit_entries (id_read_statement_id)
  where id_read_statement_id is not null;

create function public.charge_statement_id_read(
  p_organization_id uuid,
  p_statement_id uuid,
  p_key text,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_allowance int,
  p_previous_start timestamptz,
  p_previous_end timestamptz,
  p_previous_allowance int
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_refused boolean;
begin
  if not exists (
    select 1 from public.work_accident_statements s
    where s.id = p_statement_id and s.organization_id = p_organization_id
      and s.state = 'requested' and s.id_photo_deleted_at is null
    for share
  ) then
    return 'statement_not_awaiting';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('credits:' || p_organization_id::text, 0));
  if exists (
    select 1 from public.credit_entries
    where key = p_key and id_read_statement_id = p_statement_id
  ) then
    return 'charged';
  end if;
  if exists (
    select 1 from public.credit_entries charge
    where charge.id_read_statement_id = p_statement_id and not exists (
      select 1 from public.credit_entries refund where refund.key = 'refund:' || charge.key
    )
    offset 4
  ) then
    return 'limit_reached';
  end if;

  select refused into v_refused from public.charge_credits(
    p_organization_id, 'id_read', 1, null, null, null, p_key, true,
    p_period_start, p_period_end, p_allowance, p_previous_start, p_previous_end, p_previous_allowance,
    p_block_cents => null
  );
  if v_refused then
    return 'insufficient_credits';
  end if;
  update public.credit_entries set id_read_statement_id = p_statement_id
  where key = p_key and organization_id = p_organization_id and kind = 'id_read'
    and id_read_statement_id is null;
  if not found then
    raise exception 'id_read_charge_key_already_used' using errcode = '23505';
  end if;
  return 'charged';
end;
$$;

revoke all on function public.charge_statement_id_read(uuid, uuid, text, timestamptz, timestamptz, int,
  timestamptz, timestamptz, int) from public, anon, authenticated;
grant execute on function public.charge_statement_id_read(uuid, uuid, text, timestamptz, timestamptz, int,
  timestamptz, timestamptz, int) to service_role;

alter policy upload_work_accident_statement_objects on storage.objects
  with check (bucket_id = 'work-accident-statements' and storage.filename(name) <> 'id-photo'
    and private.can_upload_work_accident_statement_object(name));

create function private.keep_work_accident_statement_id_photo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_path text;
begin
  select s.id, s.id_photo_path into v_id, v_path
  from public.work_accident_statements s
  join public.work_accident_cases a on a.id = s.case_id
  join public.clients c on c.id = s.client_id
  where s.storage_prefix = regexp_replace(new.name, '/[^/]+$', '')
    and s.role <> 'medical_declaration'
    and s.state = 'requested' and s.id_photo_deleted_at is null
    and (s.id_document_type is null or s.id_document_type = 'ci')
    and a.ending = 'none' and a.deleting_at is null and a.itm_approval_received_on is null
    and c.archived_at is null
  for no key update of s for share of a, c;
  if not found then
    raise exception 'statement_not_awaiting' using errcode = 'WAS01';
  end if;
  if v_path is null then
    update public.work_accident_statements set id_photo_path = new.name where id = v_id;
  end if;
  return new;
end;
$$;

create trigger keep_work_accident_statement_id_photo
  after insert or update on storage.objects
  for each row
  when (new.bucket_id = 'work-accident-statements' and storage.filename(new.name) = 'id-photo')
  execute function private.keep_work_accident_statement_id_photo();

revoke all on function private.keep_work_accident_statement_id_photo() from public, anon, authenticated;

commit;
