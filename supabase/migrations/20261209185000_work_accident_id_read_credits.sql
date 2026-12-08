alter type public.credit_entry_kind add value 'id_read';
alter type public.credit_entry_kind add value 'id_read_refund';

-- Compare the new kinds as text where Postgres checks expressions before the enum change commits.
alter table public.credit_entries
  drop constraint credit_entries_sign,
  add constraint credit_entries_sign check (
    case kind::text
      when 'import_start' then credits <= 0
      when 'scanned_page' then credits <= 0
      when 'library_part' then credits <= 0
      when 'safety_sheet' then credits <= 0
      when 'id_read' then credits = -1
      when 'id_read_refund' then credits = 1
      when 'import_pages' then credits <> 0
      else credits > 0
    end
  ),
  add constraint credit_entries_id_read check (
    kind::text not in ('id_read', 'id_read_refund')
    or (import_id is null and import_file_id is null and page is null)
  );

create or replace function public.credit_period_counts(
  p_organization_id uuid,
  p_period_start timestamptz,
  p_period_end timestamptz
)
returns table (granted int, used int, extra int, extra_used int)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(sum(e.credits) filter (where e.kind = 'grant'), 0)::int,
    coalesce(-sum(e.credits - e.gift_credits - e.extra_credits) filter (where e.kind in (
      'import_start', 'import_pages', 'scanned_page', 'refund', 'library_part', 'library_part_refund',
      'safety_sheet', 'safety_sheet_refund'
    ) or e.kind::text in ('id_read', 'id_read_refund')), 0)::int,
    (select 100 * count(*)::int from public.credit_extra_blocks b
      where b.organization_id = p_organization_id
        and b.created_at >= p_period_start and b.created_at < p_period_end),
    coalesce(-sum(e.extra_credits), 0)::int
  from public.credit_entries e
  where e.organization_id = p_organization_id
    and e.created_at >= p_period_start
    and e.created_at < p_period_end;
$$;

create or replace function public.charge_credits(
  p_organization_id uuid,
  p_kind public.credit_entry_kind,
  p_credits int,
  p_import_id uuid,
  p_import_file_id uuid,
  p_page int,
  p_key text,
  p_require boolean,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_allowance int,
  p_previous_start timestamptz,
  p_previous_end timestamptz,
  p_previous_allowance int,
  p_import_part public.import_library_part default null,
  p_block_cents int default null
)
returns table (charged int, refused boolean, balance int, gift_left int, extra_blocks int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current record;
  existing public.credit_entries;
  ceiling int;
  bought int := 0;
  blocks_left int := 0;
  blocks int := 0;
  from_month int;
  from_gift int;
  from_extra int;
  rest int;
  below int;
begin
  if p_kind not in ('import_start', 'import_pages', 'scanned_page', 'library_part', 'safety_sheet', 'id_read')
    or p_credits is null or p_credits < 0 or p_key is null
    or (p_kind = 'library_part') <> (p_import_part is not null)
    or (p_kind = 'safety_sheet' and p_import_id is not null)
    or (p_kind = 'id_read' and (
      p_credits <> 1 or p_require is distinct from true or p_import_id is not null
      or p_import_file_id is not null or p_page is not null
    )) then
    raise exception 'not_a_charge' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('credits:' || p_organization_id::text, 0));

  select * into current from public.credit_balance(
    p_organization_id, p_period_start, p_period_end, p_allowance,
    p_previous_start, p_previous_end, p_previous_allowance
  );

  select * into existing from public.credit_entries e where e.key = p_key;
  if found then
    return query select -existing.credits, false, current.balance, current.gift_left, 0;
    return;
  end if;
  if p_import_id is not null and exists (
    select 1 from public.credit_entries e where e.import_id = p_import_id and e.kind = 'refund'
  ) then
    return query select 0, false, current.balance, current.gift_left, 0;
    return;
  end if;

  if current.balance is null then
    insert into public.credit_entries (
      organization_id, kind, credits, import_id, import_file_id, page, key, import_part
    )
    values (
      p_organization_id, p_kind, -p_credits, p_import_id, p_import_file_id, p_page, p_key, p_import_part
    );
    return query select p_credits, false, null::int, current.gift_left, 0;
    return;
  end if;

  if p_block_cents is not null and p_block_cents > 0 then
    select e.ceiling_cents into ceiling from public.usage_extras e
    where e.organization_id = p_organization_id and e.kind = 'credits';
    if ceiling is not null then
      bought := current.extra / 100;
      blocks_left := greatest(0, ceiling / p_block_cents - bought);
    end if;
  end if;

  if p_require and (
    case when ceiling is null then current.balance else greatest(current.balance, 0) end
    + current.gift_left + current.extra_left + 100 * blocks_left
  ) < p_credits then
    return query select 0, true, current.balance, current.gift_left, 0;
    return;
  end if;

  from_month := least(p_credits, greatest(current.balance, 0));
  from_gift := least(p_credits - from_month, current.gift_left);
  rest := p_credits - from_month - from_gift;
  from_extra := least(rest, current.extra_left);
  rest := rest - from_extra;
  if rest > 0 and blocks_left > 0 then
    blocks := least(blocks_left, ceil(rest / 100.0)::int);
    insert into public.credit_extra_blocks (organization_id, period_start, period_end, number)
    select p_organization_id, p_period_start, p_period_end, bought + n
    from generate_series(1, blocks) n;
    from_extra := from_extra + least(rest, 100 * blocks);
    rest := rest - least(rest, 100 * blocks);
  end if;
  below := least(rest, greatest(0, current.balance - from_month + 150));

  perform public.open_credit_period(
    p_organization_id, p_period_start, p_period_end, p_allowance, current.shortfall
  );
  insert into public.credit_entries (
    organization_id, kind, credits, gift_credits, extra_credits, import_id, import_file_id, page,
    key, import_part
  )
  values (
    p_organization_id, p_kind, -(from_month + from_gift + from_extra + below), -from_gift,
    -from_extra, p_import_id, p_import_file_id, p_page, p_key, p_import_part
  );

  return query select
    from_month + from_gift + from_extra + below, false,
    current.balance - from_month - below, current.gift_left - from_gift, blocks;
end;
$$;

create function private.refund_credits(
  p_key text,
  p_kind public.credit_entry_kind,
  p_refund_kind public.credit_entry_kind
)
returns int
language plpgsql
set search_path = ''
as $$
declare
  charge public.credit_entries;
  refund_key text := 'refund:' || p_key;
begin
  select * into charge from public.credit_entries e
  where e.key = p_key and e.kind = p_kind;
  if not found or charge.credits = 0 then
    return 0;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('credits:' || charge.organization_id::text, 0));
  if exists (select 1 from public.credit_entries e where e.key = refund_key) then
    return 0;
  end if;
  insert into public.credit_entries (organization_id, kind, credits, gift_credits, key)
  values (charge.organization_id, p_refund_kind, -charge.credits, -charge.gift_credits, refund_key);
  return -charge.credits;
end;
$$;

revoke all on function private.refund_credits(text, public.credit_entry_kind, public.credit_entry_kind)
  from public, anon, authenticated;

-- plpgsql, because a SQL body would check the kinds added above inside this same transaction.
create function public.refund_id_read_credits(p_key text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
begin
  return private.refund_credits(p_key, 'id_read', 'id_read_refund');
end;
$$;

create or replace function public.refund_safety_sheet_credits(p_key text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
begin
  return private.refund_credits(p_key, 'safety_sheet', 'safety_sheet_refund');
end;
$$;

revoke all on function public.refund_id_read_credits(text) from public, anon, authenticated;
grant execute on function public.refund_id_read_credits(text) to service_role;
