// Meta Conversions API — shared server-side code for the Vercel functions in
// this folder (files starting with "_" are not exposed as routes).
//
// Environment variables (Vercel → Settings → Environment Variables):
//   META_CAPI_ACCESS_TOKEN     required — never put it in code or the frontend
//   CAPI_SHARED_SECRET         required for Purchase (Supabase → Vercel calls)
//   META_CAPI_TEST_EVENT_CODE  optional — set while testing in Events Manager
//                              → Test Events, remove afterwards

import { createHash } from 'node:crypto'

export const PIXEL_ID = '1511309364473390'
const GRAPH_URL = `https://graph.facebook.com/v26.0/${PIXEL_ID}/events`
const CURRENCY = 'KWD'
const MAX_ITEMS = 100

const sha256 = (value) => createHash('sha256').update(value, 'utf8').digest('hex')

// ---- Normalisation (Meta's customer-information format) --------------------

const clean = (v) => (typeof v === 'string' ? v.trim() : '')

function normalizeEmail(email) {
  const e = clean(email).toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : ''
}

// Digits only, with country code and no leading "+"/"00". Kuwaiti numbers are
// 8 digits and are usually typed without the 965.
export function normalizePhone(phone) {
  let digits = clean(phone)
    // Arabic-Indic and Persian digits -> ASCII
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '')
    .replace(/^00/, '')
  if (digits.length === 8) digits = `965${digits}`
  return digits.length >= 10 && digits.length <= 15 ? digits : ''
}

// Lowercase, punctuation removed; Arabic letters are kept (UTF-8).
const normalizeName = (name) =>
  clean(name)
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()

export function splitName(fullName) {
  const parts = clean(fullName).split(/\s+/).filter(Boolean)
  return { firstName: parts[0] || '', lastName: parts.length > 1 ? parts[parts.length - 1] : '' }
}

/**
 * Builds Meta's `user_data`. Contact details are SHA-256 hashed; IP, user
 * agent, fbp and fbc are sent as they are (Meta requires that).
 */
export function buildUserData({ email, phone, fullName, clientIp, userAgent, fbp, fbc }) {
  const userData = {}
  const em = normalizeEmail(email)
  const ph = normalizePhone(phone)
  const { firstName, lastName } = splitName(fullName)
  const fn = normalizeName(firstName)
  const ln = normalizeName(lastName)

  if (em) userData.em = [sha256(em)]
  if (ph) userData.ph = [sha256(ph)]
  if (fn) userData.fn = [sha256(fn)]
  if (ln) userData.ln = [sha256(ln)]
  userData.country = [sha256('kw')]
  if (clean(clientIp)) userData.client_ip_address = clean(clientIp)
  if (clean(userAgent)) userData.client_user_agent = clean(userAgent).slice(0, 1000)
  if (/^fb\.\d\.\d+\..+/.test(clean(fbp))) userData.fbp = clean(fbp).slice(0, 500)
  if (/^fb\.\d\.\d+\..+/.test(clean(fbc))) userData.fbc = clean(fbc).slice(0, 500)
  return userData
}

// ---- Event payload --------------------------------------------------------

const money = (n) => {
  const v = Number(n)
  return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null
}

/** custom_data from { value, items: [{ productId, quantity, unitPrice }], contentName } */
export function buildCustomData({ value, items, contentName }) {
  const list = (Array.isArray(items) ? items : [])
    .slice(0, MAX_ITEMS)
    .filter((i) => i && i.productId != null)
    .map((i) => ({
      id: String(i.productId).slice(0, 100),
      quantity: Math.max(1, Math.floor(Number(i.quantity)) || 1),
      item_price: money(i.unitPrice) ?? 0,
    }))

  const data = { currency: CURRENCY, value: money(value) ?? 0 }
  if (list.length) {
    data.content_type = 'product'
    data.content_ids = list.map((i) => i.id)
    data.contents = list
    data.num_items = list.reduce((s, i) => s + i.quantity, 0)
  }
  if (clean(contentName)) data.content_name = clean(contentName).slice(0, 200)
  return data
}

/**
 * Sends one event. Returns { ok, status, eventsReceived, error } and never
 * throws; the access token is never logged or returned.
 */
export async function sendEvent({ eventName, eventId, eventSourceUrl, userData, customData }) {
  const token = process.env.META_CAPI_ACCESS_TOKEN
  if (!token) return { ok: false, status: 503, error: 'META_CAPI_ACCESS_TOKEN is not set' }

  const body = {
    data: [
      {
        event_name: eventName,
        event_time: Math.floor(Date.now() / 1000),
        event_id: eventId,
        action_source: 'website',
        event_source_url: eventSourceUrl || undefined,
        user_data: userData,
        custom_data: customData,
      },
    ],
    access_token: token,
  }
  const testCode = process.env.META_CAPI_TEST_EVENT_CODE
  if (testCode) body.test_event_code = testCode

  try {
    const res = await fetch(GRAPH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      const error = json?.error?.error_user_msg || json?.error?.message || `HTTP ${res.status}`
      console.error(`Meta CAPI ${eventName} rejected:`, error)
      return { ok: false, status: 502, error }
    }
    return { ok: true, status: 200, eventsReceived: json.events_received }
  } catch (err) {
    console.error(`Meta CAPI ${eventName} failed:`, err?.message)
    return { ok: false, status: 502, error: 'request_failed' }
  }
}
