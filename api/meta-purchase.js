// POST /api/meta-purchase — server-side Purchase.
//
// Called only by the Supabase payment functions (verify-payment and webhook),
// after MyFatoorah has confirmed the order is paid and the database has
// claimed the send (order_tracking.meta_purchase_sent_at), so each order is
// sent once. Authenticated with the CAPI_SHARED_SECRET header.
//
// event_id is `order_<orderId>` — the same one the browser pixel uses.

import { timingSafeEqual } from 'node:crypto'
import { buildCustomData, buildUserData, sendEvent } from './_capi.js'

function authorized(req) {
  const expected = Buffer.from(process.env.CAPI_SHARED_SECRET || '')
  const given = Buffer.from(String(req.headers['x-capi-secret'] || ''))
  return expected.length > 0 && expected.length === given.length && timingSafeEqual(expected, given)
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false })
  if (!authorized(req)) return res.status(401).json({ ok: false })

  const { orderId, value, items, sourceUrl, customer = {}, context = {} } = req.body || {}

  if (typeof orderId !== 'string' || !orderId || !(Number(value) > 0)) {
    return res.status(400).json({ ok: false, error: 'orderId and a positive value are required' })
  }

  const result = await sendEvent({
    eventName: 'Purchase',
    eventId: `order_${orderId}`,
    eventSourceUrl: sourceUrl,
    userData: buildUserData({
      email: customer.email,
      phone: customer.phone,
      fullName: customer.fullName,
      clientIp: context.clientIp,
      userAgent: context.userAgent,
      fbp: context.fbp,
      fbc: context.fbc,
    }),
    customData: { ...buildCustomData({ value, items }), order_id: orderId },
  })

  return res.status(result.status).json(result)
}
