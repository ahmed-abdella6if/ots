-- Quantity offers ("3 pieces of product X for 5 KWD") and admin-managed
-- customer reviews (homepage + under a product).
--
-- Safe to run more than once.

-- ---------------------------------------------------------------------
-- 1) Quantity offers
-- ---------------------------------------------------------------------
-- One row = "buy `quantity` pieces of this product for `price` in total".
-- A product can have several rows (e.g. 2 for 3.5, 3 for 5, 6 for 9); the
-- cart/checkout always picks the cheapest combination for the customer.

create table if not exists product_offers (
  id uuid primary key default uuid_generate_v4(),
  product_id uuid not null references products(id) on delete cascade,
  quantity int not null check (quantity >= 2),
  price numeric(10,2) not null check (price >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (product_id, quantity)
);

create index if not exists product_offers_product_idx on product_offers(product_id);

alter table product_offers enable row level security;

drop policy if exists "Anyone can view active product offers" on product_offers;
create policy "Anyone can view active product offers"
  on product_offers for select
  using (is_active = true or is_admin());

drop policy if exists "Admins can manage product offers" on product_offers;
create policy "Admins can manage product offers"
  on product_offers for all
  using (is_admin())
  with check (is_admin());

-- ---------------------------------------------------------------------
-- 2) Customer reviews
-- ---------------------------------------------------------------------
-- Written/uploaded by the admin (name + stars + text and/or a screenshot).
--   show_on_home = true      -> appears in the homepage reviews section
--   product_id   = <product> -> appears under that product's page
-- Either, both, or (hidden) neither.

create table if not exists reviews (
  id uuid primary key default uuid_generate_v4(),
  product_id uuid references products(id) on delete cascade,
  customer_name text not null,
  rating int not null default 5 check (rating between 1 and 5),
  comment text,
  image_url text,
  show_on_home boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  check (coalesce(btrim(comment), '') <> '' or image_url is not null)
);

create index if not exists reviews_product_idx on reviews(product_id);
create index if not exists reviews_home_idx on reviews(show_on_home) where show_on_home;

alter table reviews enable row level security;

drop policy if exists "Anyone can view active reviews" on reviews;
create policy "Anyone can view active reviews"
  on reviews for select
  using (is_active = true or is_admin());

drop policy if exists "Admins can manage reviews" on reviews;
create policy "Admins can manage reviews"
  on reviews for all
  using (is_admin())
  with check (is_admin());
