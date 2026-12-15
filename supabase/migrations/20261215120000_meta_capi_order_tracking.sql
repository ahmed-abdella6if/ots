-- Meta Conversions API: what is needed to send a server-side Purchase once.
--
-- One row per order, written by the payment Edge Functions only:
--   fbp / fbc / client_ip / user_agent / source_url  captured from the
--       customer's browser when they start paying (the webhook that may
--       confirm the payment has no access to them)
--   meta_purchase_sent_at  claimed atomically before sending, so an order's
--       Purchase can never be sent twice
--
-- RLS is on with NO policies: only the service role (Edge Functions) can read
-- or write it. Safe to run more than once.

create table if not exists order_tracking (
  order_id uuid primary key references orders(id) on delete cascade,
  fbp text,
  fbc text,
  client_ip text,
  user_agent text,
  source_url text,
  meta_purchase_sent_at timestamptz,
  created_at timestamptz not null default now()
);

alter table order_tracking enable row level security;
