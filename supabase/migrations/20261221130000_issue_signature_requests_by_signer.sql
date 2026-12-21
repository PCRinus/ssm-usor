-- A training of 500 people can issue 2,000 requests, and the data API answers at most 1,000 rows
-- (max_rows), so the signers past them were never told. One row per signer and slot stays under it:
-- a training has at most 500 attendees and three other signers.
drop function public.issue_signature_requests(jsonb);

create function public.issue_signature_requests(p_requests jsonb)
returns table (signer_account_id uuid, slot public.signer_slot, ids uuid[])
language plpgsql
security definer
set search_path = ''
as $$
declare
  organization uuid := public.current_organization_id();
  item jsonb;
  record public.training_records;
  issued uuid;
  issued_ids uuid[] := '{}';
begin
  if organization is null then
    raise exception 'not_member' using errcode = '42501';
  end if;
  for item in select value from jsonb_array_elements(p_requests) loop
    select * into record from public.training_records r
    where r.id = (item ->> 'training_record_id')::uuid and r.organization_id = organization;
    if not found then
      raise exception 'record_not_found' using errcode = 'P0002';
    end if;
    if item ->> 'replaces' is not null then
      update public.signature_requests q
      set state = 'void', voided_at = now(), void_reason = item ->> 'reason'
      where q.id = (item ->> 'replaces')::uuid
        and q.training_record_id = record.id
        and q.slot = (item ->> 'slot')::public.signer_slot
        and q.state = 'pending';
    end if;
    if item ->> 'signer_account_id' is not null then
      insert into public.signature_requests as q (
        organization_id, client_id, training_record_id, slot, signer_account_id, issued_by
      )
      values (
        record.organization_id, record.client_id, record.id,
        (item ->> 'slot')::public.signer_slot, (item ->> 'signer_account_id')::uuid, auth.uid()
      )
      returning q.id into issued;
      issued_ids := issued_ids || issued;
    end if;
  end loop;
  return query
  select q.signer_account_id, q.slot, array_agg(q.id)
  from public.signature_requests q
  where q.id = any (issued_ids)
  group by q.signer_account_id, q.slot;
end;
$$;

revoke all on function public.issue_signature_requests(jsonb) from public, anon;
grant execute on function public.issue_signature_requests(jsonb) to authenticated, service_role;
