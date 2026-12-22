-- Fixed sets: "this pants + this t-shirt for 10". A set is a bundle_offers row
-- with is_set = true; the customer needs every listed product, in the listed
-- quantity. (is_set = false stays a mix-and-match offer.)
--
-- Run after 20261222120000_bundle_offers.sql. Safe to run more than once.

alter table bundle_offers add column if not exists is_set boolean not null default false;
alter table bundle_offer_products add column if not exists quantity int not null default 1 check (quantity >= 1);
