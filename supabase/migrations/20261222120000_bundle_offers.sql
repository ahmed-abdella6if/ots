-- Mix-and-match offers: "any 6 pieces from these products for 5 KWD".
--
-- One bundle_offers row is the offer; bundle_offer_products lists the products
-- the admin picked for it. (Single-product offers stay in product_offers.)
--
-- Safe to run more than once.

create table if not exists bundle_offers (
  id uuid primary key default uuid_generate_v4(),
  name text,
  quantity int not null check (quantity >= 2),
  price numeric(10,2) not null check (price >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists bundle_offer_products (
  offer_id uuid not null references bundle_offers(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  primary key (offer_id, product_id)
);

create index if not exists bundle_offer_products_product_idx on bundle_offer_products(product_id);

alter table bundle_offers enable row level security;
alter table bundle_offer_products enable row level security;

drop policy if exists "Anyone can view active bundle offers" on bundle_offers;
create policy "Anyone can view active bundle offers"
  on bundle_offers for select
  using (is_active = true or is_admin());

drop policy if exists "Admins can manage bundle offers" on bundle_offers;
create policy "Admins can manage bundle offers"
  on bundle_offers for all
  using (is_admin())
  with check (is_admin());

drop policy if exists "Anyone can view products of active bundle offers" on bundle_offer_products;
create policy "Anyone can view products of active bundle offers"
  on bundle_offer_products for select
  using (exists (
    select 1 from bundle_offers b where b.id = offer_id and (b.is_active = true or is_admin())
  ));

drop policy if exists "Admins can manage bundle offer products" on bundle_offer_products;
create policy "Admins can manage bundle offer products"
  on bundle_offer_products for all
  using (is_admin())
  with check (is_admin());
