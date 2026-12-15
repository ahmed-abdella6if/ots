// POST /api/meta-capi — server copy of the browser's ViewContent, AddToCart
// and InitiateCheckout events. The browser sends the same event_id it gave the
// pixel, so Meta de-duplicates the pair.
//
// Purchase is deliberately NOT accepted here: anyone can call this route, so
// Purchase only comes through /api/meta-purchase after the payment gateway
// has confirmed the order.
//
// GET returns { configured } so the setup can be checked without exposing
// anything.

import { buildCustomData, buildUserData, sendEvent } from './_capi.js'

const ALLOWED_EVENTS = new Set(['ViewContent', 'AddToCart', 'InitiateCheckout'])

function isSameSite(req) {
  const origin = req.headers.origin
  if (!origin) return false
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({ configured: Boolean(process.env.META_CAPI_ACCESS_TOKEN) })
  }
  if (req.method !== 'POST') return res.status(405).json({ ok: false })
  if (!isSameSite(req)) return res.status(403).json({ ok: false })

  const body = typeof req.body === 'object' && req.body ? req.body : {}
  const { eventName, eventId, sourceUrl, value, items, contentName, user = {}, fbp, fbc } = body

  if (!ALLOWED_EVENTS.has(eventName) || typeof eventId !== 'string' || !/^[\w-]{8,100}$/.test(eventId)) {
    return res.status(400).json({ ok: false })
  }

  const result = await sendEvent({
    eventName,
    eventId,
    eventSourceUrl: typeof sourceUrl === 'string' ? sourceUrl.slice(0, 1000) : undefined,
    userData: buildUserData({
      email: user?.email,
      phone: user?.phone,
      fullName: user?.fullName,
      clientIp: String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || '').split(',')[0],
      userAgent: req.headers['user-agent'],
      fbp,
      fbc,
    }),
    customData: buildCustomData({ value, items, contentName }),
  })

  return res.status(result.status).json({ ok: result.ok })
}
