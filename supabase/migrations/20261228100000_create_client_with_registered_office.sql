-- A client and its active registered-office workplace in one transaction: a client left without
-- its office row would still hold its CUI against every retry.
create or replace function public.create_client_with_registered_office(
  p_legal_name text,
  p_cui text,
  p_vat_payer boolean,
  p_caen_code text default null,
  p_trade_register_number text default null,
  p_county_code text default null,
  p_locality text default null,
  p_address_line text default null,
  p_legal_representative_name text default null,
  p_legal_representative_role text default null,
  p_declared_employee_count integer default null,
  p_contact_name text default null,
  p_contact_email text default null,
  p_contact_phone text default null
)
returns setof public.clients
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_organization_id uuid := public.current_organization_id();
  v_user_id uuid := auth.uid();
  v_client public.clients;
begin
  insert into public.clients (
    organization_id,
    legal_name,
    cui,
    vat_payer,
    caen_code,
    trade_register_number,
    county_code,
    locality,
    address_line,
    legal_representative_name,
    legal_representative_role,
    declared_employee_count,
    contact_name,
    contact_email,
    contact_phone,
    stage,
    created_by
  )
  values (
    v_organization_id,
    p_legal_name,
    p_cui,
    p_vat_payer,
    p_caen_code,
    p_trade_register_number,
    p_county_code,
    p_locality,
    p_address_line,
    p_legal_representative_name,
    p_legal_representative_role,
    p_declared_employee_count,
    p_contact_name,
    p_contact_email,
    p_contact_phone,
    'client',
    v_user_id
  )
  returning * into v_client;

  insert into public.client_workplaces (
    organization_id,
    client_id,
    name,
    is_registered_office,
    office_has_activity,
    kind,
    county_code,
    locality,
    address_line,
    created_by
  )
  values (
    v_organization_id,
    v_client.id,
    'Sediu social',
    true,
    true,
    'fixed_space',
    p_county_code,
    p_locality,
    p_address_line,
    v_user_id
  );

  return next v_client;
end;
$$;

revoke all on function public.create_client_with_registered_office(
  text, text, boolean, text, text, text, text, text, text, text, integer, text, text, text
) from public, anon;

grant execute on function public.create_client_with_registered_office(
  text, text, boolean, text, text, text, text, text, text, text, integer, text, text, text
) to authenticated;
