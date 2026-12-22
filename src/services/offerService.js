// Quantity offers ("3 pieces for 5 KWD") — see utils/offers.js for the pricing
// maths and supabase/migrations/20261212120000_offers_and_reviews.sql for the
// table. Customers can only read active rows (RLS); admins manage them.

import { supabase } from '../lib/supabaseClient'

const COLUMNS = 'id, product_id, quantity, price, is_active, created_at'

function mapOffer(row) {
  return {
    id: row.id,
    productId: row.product_id,
    quantity: row.quantity,
    price: Number(row.price),
    isActive: row.is_active,
  }
}

// ---- Mix-and-match offers (several products in one offer) ------------------

const bundleColumns = (itemColumns) => `id, name, quantity, price, is_set, is_active, created_at,
  items:bundle_offer_products(${itemColumns},
    product:products(id, name, name_en, slug, is_active, base_price, has_discount, discount_price,
      images:product_images(image_url, color_id, is_primary, sort_order),
      colors:product_colors(id, name, hex_code, sort_order, is_active)))`

// Runs a bundle_offers query; if the color_ids column isn't there yet, runs it
// without, so existing offers keep working.
async function selectBundles(build) {
  let result = await build(bundleColumns('product_id, quantity, color_ids'))
  if (result.error) result = await build(bundleColumns('product_id, quantity'))
  if (result.error) throw result.error
  return (result.data || []).map(mapBundle)
}

// The colors an item is limited to (none = any color).
function chosenColors(item) {
  const wanted = item.color_ids || []
  return (item.product?.colors || [])
    .filter((c) => wanted.includes(c.id) && c.is_active !== false)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
}

function mapBundle(row) {
  const items = row.items || []
  const unit = (p) => Number(p.has_discount && p.discount_price != null ? p.discount_price : p.base_price)
  // What the pieces of a fixed set cost bought separately ("instead of").
  const normalTotal =
    Math.round(items.reduce((s, i) => s + (i.product ? unit(i.product) * i.quantity : 0), 0) * 100) / 100
  return {
    id: row.id,
    name: row.name || '',
    quantity: row.quantity,
    price: Number(row.price),
    isActive: row.is_active,
    isSet: row.is_set,
    items: items.map((i) => ({
      productId: i.product_id,
      quantity: i.quantity,
      colorIds: i.color_ids || [],
      colorNames: chosenColors(i).map((c) => c.name),
    })),
    normalTotal,
    // False when a product (or every chosen color of it) is unavailable, so the
    // set can't be bought.
    complete: items.every((i) => i.product?.is_active && (!i.color_ids?.length || chosenColors(i).length > 0)),
    productIds: items.map((i) => i.product_id),
    // For showing the choices; hidden/inactive products are left out.
    products: items
      .filter((i) => i.product?.is_active)
      .map((item) => {
        const { product: p, quantity } = item
        const colors = chosenColors(item)
        const images = [...(p.images || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        // Show the offer's color if it has its own photo.
        const image =
          images.find((img) => colors.some((c) => c.id === img.color_id)) ||
          images.find((img) => img.is_primary) ||
          images[0]
        return {
          id: p.id,
          name: p.name,
          nameEn: p.name_en,
          slug: p.slug,
          imageUrl: image?.image_url || null,
          quantity,
          colors: colors.map((c) => ({ id: c.id, name: c.name, hexCode: c.hex_code })),
        }
      }),
  }
}

async function getActiveBundles() {
  try {
    const bundles = await selectBundles((columns) =>
      supabase.from('bundle_offers').select(columns).eq('is_active', true)
    )
    return bundles.filter((b) => !b.isSet || b.complete)
  } catch (err) {
    // e.g. the bundle_offers migrations haven't been run yet
    console.error('Failed to load bundle offers:', err?.message || err)
    return []
  }
}

/** Active fixed sets that really save money, for the Sale page. */
export async function getActiveSets() {
  return (await getActiveBundles()).filter((b) => b.isSet && b.price < b.normalTotal)
}

async function getActiveBundlesFor(ids) {
  return (await getActiveBundles()).filter((b) => b.productIds.some((id) => ids.includes(id)))
}

/**
 * Active offers for a set of products (storefront: product page, cart,
 * checkout): single-product offers ({ productId }) and mix offers
 * ({ productIds, products }). Never throws — if the offers tables are
 * unreachable the store simply prices at normal prices.
 * @param {string[]} productIds
 */
export async function getActiveOffersForProducts(productIds) {
  const ids = [...new Set((productIds || []).filter(Boolean))]
  if (ids.length === 0) return []
  const [single, mix] = await Promise.all([getActiveProductOffers(ids), getActiveBundlesFor(ids)])
  return [...single, ...mix]
}

async function getActiveProductOffers(ids) {
  try {
    const { data, error } = await supabase
      .from('product_offers')
      .select(COLUMNS)
      .in('product_id', ids)
      .eq('is_active', true)
      .order('quantity', { ascending: true })
    if (error) throw error
    return (data || []).map(mapOffer)
  } catch (err) {
    console.error('Failed to load offers:', err?.message || err)
    return []
  }
}

// ---- Admin ----------------------------------------------------------------

export async function getBundlesAdmin() {
  return selectBundles((columns) =>
    supabase.from('bundle_offers').select(columns).order('created_at', { ascending: false })
  )
}

/**
 * Creates (no id) or updates a mix offer or fixed set and its products.
 * `items` is [{ productId, quantity, colorIds }]; per-product quantity only
 * matters for sets, and an empty colorIds means any color.
 */
export async function saveBundle({ id, name, isSet, quantity, price, items }) {
  const productIds = items.map((i) => i.productId)
  const values = {
    name: name?.trim() || null,
    is_set: isSet,
    quantity: isSet ? items.reduce((s, i) => s + i.quantity, 0) : quantity,
    price,
  }
  const query = id
    ? supabase.from('bundle_offers').update(values).eq('id', id)
    : supabase.from('bundle_offers').insert({ ...values, is_active: true })
  const { data, error } = await query.select('id').single()
  if (error) throw error

  // Add the chosen products first, then remove the unticked ones, so a failure
  // never leaves an existing offer empty.
  const { error: addError } = await supabase.from('bundle_offer_products').upsert(
    items.map((i) => ({
      offer_id: data.id,
      product_id: i.productId,
      quantity: isSet ? i.quantity : 1,
      color_ids: i.colorIds || [],
    })),
    { onConflict: 'offer_id,product_id' }
  )
  if (addError) {
    if (!id) await supabase.from('bundle_offers').delete().eq('id', data.id)
    throw addError
  }
  if (id) {
    const { error: removeError } = await supabase
      .from('bundle_offer_products')
      .delete()
      .eq('offer_id', id)
      .not('product_id', 'in', `(${productIds.join(',')})`)
    if (removeError) throw removeError
  }
}

export async function setBundleActive(offerId, isActive) {
  const { error } = await supabase.from('bundle_offers').update({ is_active: isActive }).eq('id', offerId)
  if (error) throw error
}

export async function deleteBundle(offerId) {
  const { error } = await supabase.from('bundle_offers').delete().eq('id', offerId)
  if (error) throw error
}

export async function getOffersForProductAdmin(productId) {
  const { data, error } = await supabase
    .from('product_offers')
    .select(COLUMNS)
    .eq('product_id', productId)
    .order('quantity', { ascending: true })
  if (error) throw error
  return (data || []).map(mapOffer)
}

export async function createOffer({ productId, quantity, price }) {
  const { data, error } = await supabase
    .from('product_offers')
    .insert({ product_id: productId, quantity, price, is_active: true })
    .select(COLUMNS)
    .single()
  if (error) throw error
  return mapOffer(data)
}

export async function updateOffer(offerId, { quantity, price }) {
  const { data, error } = await supabase
    .from('product_offers')
    .update({ quantity, price })
    .eq('id', offerId)
    .select(COLUMNS)
    .single()
  if (error) throw error
  return mapOffer(data)
}

export async function setOfferActive(offerId, isActive) {
  const { data, error } = await supabase
    .from('product_offers')
    .update({ is_active: isActive })
    .eq('id', offerId)
    .select(COLUMNS)
    .single()
  if (error) throw error
  return mapOffer(data)
}

export async function deleteOffer(offerId) {
  const { error } = await supabase.from('product_offers').delete().eq('id', offerId)
  if (error) throw error
}
