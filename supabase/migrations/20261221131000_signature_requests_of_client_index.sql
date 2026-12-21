-- A client's requests are read a thousand at a time, by state and in the order they were issued;
-- the client's own index sorted every request they ever had for each page. The new one starts with
-- the client too, so it also serves what the old one did.
create index signature_requests_client_state_idx
  on public.signature_requests (client_id, state, issued_at, id);
drop index public.signature_requests_client_id_idx;
