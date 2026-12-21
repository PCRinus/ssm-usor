-- The API names the text version when it records an agreement as signed on paper or as a clause of the
-- contract. For an employee with no agreement yet that is an insert, which the update grant of
-- 20261209180000 does not cover.
grant insert (text_version) on public.employee_signing_agreements to authenticated;
