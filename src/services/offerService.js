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

/**
 * Active offers for a set of products (storefront: product page, cart,
 * checkout). Never throws — if the offers table is unreachable (or the
 * migration hasn't been run yet) the store simply prices at normal prices.
 * @param {string[]} productIds
 */
export async function getActiveOffersForProducts(productIds) {
  const ids = [...new Set((productIds || []).filter(Boolean))]
  if (ids.length === 0) return []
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
