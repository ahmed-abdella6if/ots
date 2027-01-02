-- Customer order tracking: 6-character order code + phone number.
--
-- Guests can't read the orders table (row level security), so these two
-- functions are the only window they get:
--   track_order(code, phone)  status and items of ONE order, only when both
--                             match. No name, address or email is returned.
--   get_order_code(order_id)  the 6-character code to show after payment (the
--                             order id is a random UUID only the buyer has).
--
-- The code is the part of order_number after the dash. Safe to run more than once.

-- Same phone written different ways ("9999 8888", "+965 99998888", Arabic
-- digits) compares equal.
create or replace function normalize_kw_phone(p_phone text)
returns text
language sql
immutable
as $$
  select case when length(d) = 8 then '965' || d else d end
  from (
    select regexp_replace(
      regexp_replace(translate(coalesce(p_phone, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '\D', '', 'g'),
      '^00', ''
    ) as d
  ) digits
$$;

create or replace function track_order(p_code text, p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_code text := upper(regexp_replace(
    translate(coalesce(p_code, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '[^A-Za-z0-9]', '', 'g'));
  v_phone text := normalize_kw_phone(p_phone);
  v_order orders%rowtype;
begin
  if length(v_code) < 6 or length(v_phone) < 10 then
    return null;
  end if;

  select * into v_order
  from orders o
  where normalize_kw_phone(o.customer_phone) = v_phone
    and case
          -- the 6-character code, or the full number typed without care for dashes
          when length(v_code) = 6 then upper(right(o.order_number, 6)) = v_code
          else upper(replace(o.order_number, '-', '')) = v_code
        end
  order by o.created_at desc
  limit 1;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'code', upper(right(v_order.order_number, 6)),
    'createdAt', v_order.created_at,
    'orderStatus', v_order.order_status,
    'paymentStatus', v_order.payment_status,
    'subtotal', v_order.subtotal,
    'discountAmount', v_order.discount_amount,
    'shippingCost', v_order.shipping_cost,
    'total', v_order.total,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', i.product_name,
        'colorName', i.color_name,
        'sizeName', i.size_name,
        'quantity', i.quantity,
        'lineTotal', i.line_total
      )), '[]'::jsonb)
      from order_items i
      where i.order_id = v_order.id
    )
  );
end;
$$;

create or replace function get_order_code(p_order_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select upper(right(order_number, 6)) from orders where id = p_order_id
$$;

revoke all on function track_order(text, text) from public;
revoke all on function get_order_code(uuid) from public;
grant execute on function track_order(text, text) to anon, authenticated;
grant execute on function get_order_code(uuid) to anon, authenticated;
