// Order tracking for customers, including guests. Both calls go through
// database functions (see 20270102120000_order_tracking_lookup.sql); the
// orders table itself stays closed to visitors.

import { supabase } from '../lib/supabaseClient'

/** The order matching BOTH the code and the phone number, or null. */
export async function trackOrder(code, phone) {
  const { data, error } = await supabase.rpc('track_order', { p_code: code, p_phone: phone })
  if (error) throw error
  return data || null
}

/** 6-character code of an order, or null. Never throws. */
export async function getOrderCode(orderId) {
  try {
    const { data, error } = await supabase.rpc('get_order_code', { p_order_id: orderId })
    if (error) throw error
    return data || null
  } catch (err) {
    console.error('Failed to load order code:', err?.message || err)
    return null
  }
}
