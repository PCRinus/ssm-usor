-- A billing payment email to a customer is claimed by its row before sending (ADR 029):
-- concurrent Stripe deliveries (such as .deleted and .updated) or retries must send once,
-- and a failed send releases the claim so a later attempt tries again.
create unique index subscription_changes_customer_notice_once
  on public.subscription_changes ((details ->> 'notice_key'))
  where change = 'customer_notified';
