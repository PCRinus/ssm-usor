-- A round of the ITM report's signing with no request left pending and a slot not yet signed (a
-- slot left to paper, or voided when its signer lost standing) can be started over (ADR 051). The
-- start voids it as restarted and opens the next round in the same call, so the report is never
-- left without a round between the two. A round with a request still pending is refused as
-- before, and so is one signed in both slots: that report changes only by an edit, which voids it.

alter table public.itm_report_signings
  drop constraint itm_report_signings_void_reason_valid,
  add constraint itm_report_signings_void_reason_valid
    check (void_reason in ('report_changed', 'restarted'));

create or replace function public.start_itm_report_signing(
  p_organization_id uuid,
  p_started_by uuid,
  p_year smallint,
  p_half smallint,
  p_updated_at timestamptz,
  p_frozen jsonb,
  p_storage_path text,
  p_digest text,
  p_requests jsonb
)
returns public.itm_report_signings
language plpgsql
security definer
set search_path = ''
as $$
declare
  report public.itm_reports;
  item jsonb;
  started public.itm_report_signings;
  live uuid;
begin
  if not exists (
    select 1 from public.organization_members m
    where m.user_id = p_started_by and m.organization_id = p_organization_id and m.role = 'owner'
  ) then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  if jsonb_typeof(p_requests) <> 'array' or jsonb_array_length(p_requests) = 0 then
    raise exception 'itm_report_no_signer' using errcode = 'ITM03';
  end if;

  select * into report from public.itm_reports r
  where r.organization_id = p_organization_id and r.year = p_year and r.half = p_half
  for update;
  if not found then
    if p_updated_at is not null then
      raise exception 'itm_report_changed' using errcode = 'ITM04';
    end if;
    insert into public.itm_reports (organization_id, year, half, created_by)
    values (p_organization_id, p_year, p_half, p_started_by)
    returning * into report;
  elsif report.updated_at is distinct from p_updated_at then
    raise exception 'itm_report_changed' using errcode = 'ITM04';
  end if;
  if report.sent_on is not null then
    raise exception 'itm_report_frozen' using errcode = 'ITM05';
  end if;
  select s.id into live
  from public.itm_report_signings s
  where s.itm_report_id = report.id and s.voided_at is null
  for update;
  if live is not null then
    if exists (
      select 1 from public.signature_requests q
      where q.itm_report_signing_id = live and q.state = 'pending'
    ) then
      raise exception 'itm_report_signing_started' using errcode = 'ITM06';
    end if;
    if (
      select count(*) from public.itm_report_signatures g where g.itm_report_signing_id = live
    ) = 2 then
      raise exception 'itm_report_signed' using errcode = 'ITM07';
    end if;
    -- Before the values are written: the report's own trigger would void it as changed.
    update public.itm_report_signings s
    set voided_at = now(), void_reason = 'restarted'
    where s.id = live;
  end if;

  update public.itm_reports r
  -- A restart freezes a new header, so the page dates it from the restart, not the first start.
  set frozen = p_frozen, frozen_at = case when live is null then coalesce(r.frozen_at, now()) else now() end
  where r.id = report.id;

  insert into public.itm_report_signings (
    organization_id, itm_report_id, year, half, round, storage_path, digest, started_by
  )
  values (
    p_organization_id, report.id, report.year, report.half,
    coalesce((select max(s.round) from public.itm_report_signings s where s.itm_report_id = report.id), 0) + 1,
    p_storage_path, p_digest, p_started_by
  )
  returning * into started;

  for item in select value from jsonb_array_elements(p_requests) loop
    insert into public.signature_requests (
      organization_id, itm_report_signing_id, slot, signer_account_id, issued_by
    )
    values (
      p_organization_id, started.id, (item ->> 'slot')::public.signer_slot,
      (item ->> 'signer_account_id')::uuid, p_started_by
    );
  end loop;

  return started;
end;
$$;
