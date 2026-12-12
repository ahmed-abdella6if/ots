// Customer reviews — written/uploaded by the admin, shown on the homepage
// and/or under a product. See supabase/migrations/20261212120000_offers_and_reviews.sql.
// Customers can only read active rows (RLS); admins manage everything.

import { supabase } from '../lib/supabaseClient'

const COLUMNS =
  'id, product_id, customer_name, rating, comment, image_url, show_on_home, is_active, sort_order, created_at'

function mapReview(r) {
  return {
    id: r.id,
    productId: r.product_id,
    customerName: r.customer_name,
    rating: r.rating,
    comment: r.comment,
    imageUrl: r.image_url,
    showOnHome: r.show_on_home,
    isActive: r.is_active,
    sortOrder: r.sort_order,
    createdAt: r.created_at,
  }
}

const byOrder = (q) =>
  q.order('sort_order', { ascending: true }).order('created_at', { ascending: false })

// Storefront reads never throw: if the reviews table is unreachable (or the
// migration hasn't run yet) the sections just don't appear.
export async function getHomeReviews(limit = 12) {
  try {
    const { data, error } = await byOrder(
      supabase.from('reviews').select(COLUMNS).eq('is_active', true).eq('show_on_home', true)
    ).limit(limit)
    if (error) throw error
    return (data || []).map(mapReview)
  } catch (err) {
    console.error('Failed to load reviews:', err?.message || err)
    return []
  }
}

export async function getProductReviews(productId) {
  if (!productId) return []
  try {
    const { data, error } = await byOrder(
      supabase.from('reviews').select(COLUMNS).eq('is_active', true).eq('product_id', productId)
    )
    if (error) throw error
    return (data || []).map(mapReview)
  } catch (err) {
    console.error('Failed to load product reviews:', err?.message || err)
    return []
  }
}

// ---- Admin ----------------------------------------------------------------

export async function getAllReviewsAdmin() {
  const { data, error } = await byOrder(
    supabase.from('reviews').select(`${COLUMNS}, product:products(name)`)
  )
  if (error) throw error
  return (data || []).map((r) => ({ ...mapReview(r), productName: r.product?.name || null }))
}

function toRow({ productId, customerName, rating, comment, imageUrl, showOnHome, isActive, sortOrder }) {
  return {
    product_id: productId || null,
    customer_name: customerName.trim(),
    rating,
    comment: comment?.trim() || null,
    image_url: imageUrl || null,
    show_on_home: !!showOnHome,
    is_active: isActive !== false,
    sort_order: Number(sortOrder) || 0,
  }
}

export async function createReview(review) {
  const { data, error } = await supabase.from('reviews').insert(toRow(review)).select(COLUMNS).single()
  if (error) throw error
  return mapReview(data)
}

export async function updateReview(id, review) {
  const { data, error } = await supabase
    .from('reviews')
    .update(toRow(review))
    .eq('id', id)
    .select(COLUMNS)
    .single()
  if (error) throw error
  return mapReview(data)
}

export async function setReviewActive(id, isActive) {
  const { error } = await supabase.from('reviews').update({ is_active: isActive }).eq('id', id)
  if (error) throw error
}

export async function deleteReview(id) {
  const { error } = await supabase.from('reviews').delete().eq('id', id)
  if (error) throw error
}
