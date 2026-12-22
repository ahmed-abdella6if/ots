-- Sets and mix offers can be limited to certain colors of a product
-- ("the black pants + the white t-shirt"). Empty list = any color.
--
-- Run after 20261222130000_bundle_sets.sql. Safe to run more than once.

alter table bundle_offer_products add column if not exists color_ids uuid[] not null default '{}';
