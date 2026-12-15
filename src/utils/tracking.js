// Ad-pixel tracking helpers (Meta Pixel `fbq`, Snapchat Pixel `snaptr` and
// TikTok Pixel `ttq`),
// loaded by the snippets in index.html.
//
// Safe to call anywhere: if a pixel was blocked (ad blocker, offline) or
// hasn't loaded, its half silently does nothing instead of throwing, and
// the other platform still fires. The base snippets in index.html already
// send the first PageView on a hard load; PixelRouteTracker
// (components/PixelRouteTracker.jsx) covers every in-app route change after
// that. Every event carries currency KWD.

import { newEventId, sendServerEvent } from './metaCapi'

const CURRENCY = 'KWD'

// ---- Per-platform senders ----------------------------------------------

function fb(event, params, options) {
  try {
    if (typeof window === 'undefined' || typeof window.fbq !== 'function') return
    if (options) window.fbq('track', event, params, options)
    else window.fbq('track', event, params)
  } catch {
    // tracking must never break the storefront
  }
}

function snap(event, params) {
  try {
    if (typeof window === 'undefined' || typeof window.snaptr !== 'function') return
    if (params) window.snaptr('track', event, params)
    else window.snaptr('track', event)
  } catch {
    // tracking must never break the storefront
  }
}

function tt(event, params, options) {
  try {
    if (typeof window === 'undefined' || !window.ttq || typeof window.ttq.track !== 'function') return
    if (options) window.ttq.track(event, params, options)
    else window.ttq.track(event, params)
  } catch {
    // tracking must never break the storefront
  }
}

const anyPixelLoaded = () =>
  typeof window !== 'undefined' &&
  (typeof window.fbq === 'function' ||
    typeof window.snaptr === 'function' ||
    (!!window.ttq && typeof window.ttq.track === 'function'))

const round = (n) => Math.round((Number(n) || 0) * 100) / 100
const totalQty = (items) => items.reduce((s, i) => s + (Number(i.quantity) || 0), 0)

// ---- Browsing / cart events --------------------------------------------

export function trackPageView() {
  fb('PageView')
  snap('PAGE_VIEW')
  try {
    if (window.ttq && typeof window.ttq.page === 'function') window.ttq.page()
  } catch {
    // tracking must never break the storefront
  }
}

export function trackViewContent({ id, name, price, category }) {
  // One id shared by the pixel and the Conversions API copy (de-duplication).
  const eventId = newEventId()
  sendServerEvent('ViewContent', eventId, {
    value: round(price),
    contentName: name,
    items: [{ productId: id, quantity: 1, unitPrice: round(price) }],
  })
  fb('ViewContent', {
    content_ids: [String(id)],
    content_type: 'product',
    content_name: name,
    content_category: category || undefined,
    value: round(price),
    currency: CURRENCY,
  }, { eventID: eventId })
  snap('VIEW_CONTENT', {
    item_ids: [String(id)],
    item_category: category || undefined,
    price: round(price),
    currency: CURRENCY,
  })
  tt('ViewContent', {
    contents: [{ content_id: String(id), content_type: 'product', content_name: name, quantity: 1, price: round(price) }],
    content_type: 'product',
    value: round(price),
    currency: CURRENCY,
  })
}

export function trackAddToCart({ id, name, price, quantity }) {
  const qty = Number(quantity) || 1
  const eventId = newEventId()
  sendServerEvent('AddToCart', eventId, {
    value: round(price * qty),
    contentName: name,
    items: [{ productId: id, quantity: qty, unitPrice: round(price) }],
  })
  fb('AddToCart', {
    content_ids: [String(id)],
    content_type: 'product',
    content_name: name,
    contents: [{ id: String(id), quantity: qty, item_price: round(price) }],
    value: round(price * qty),
    currency: CURRENCY,
  }, { eventID: eventId })
  snap('ADD_CART', {
    item_ids: [String(id)],
    price: round(price * qty),
    currency: CURRENCY,
    number_items: qty,
  })
  tt('AddToCart', {
    contents: [{ content_id: String(id), content_type: 'product', content_name: name, quantity: qty, price: round(price) }],
    content_type: 'product',
    value: round(price * qty),
    currency: CURRENCY,
  })
}

// items: [{ productId, quantity, unitPrice }]
export function trackInitiateCheckout({ items, value }) {
  const eventId = newEventId()
  sendServerEvent('InitiateCheckout', eventId, { value: round(value), items })
  fb('InitiateCheckout', {
    content_ids: items.map((i) => String(i.productId)),
    content_type: 'product',
    contents: items.map((i) => ({
      id: String(i.productId),
      quantity: Number(i.quantity) || 1,
      item_price: round(i.unitPrice),
    })),
    num_items: totalQty(items),
    value: round(value),
    currency: CURRENCY,
  }, { eventID: eventId })
  snap('START_CHECKOUT', {
    item_ids: items.map((i) => String(i.productId)),
    price: round(value),
    currency: CURRENCY,
    number_items: totalQty(items),
  })
  tt('InitiateCheckout', {
    contents: items.map((i) => ({
      content_id: String(i.productId),
      content_type: 'product',
      quantity: Number(i.quantity) || 1,
      price: round(i.unitPrice),
    })),
    content_type: 'product',
    value: round(value),
    currency: CURRENCY,
  })
}

// ---- Purchase ---------------------------------------------------------
//
// Where the value/items for a Purchase come from, most trusted first:
//   1. `verified` — the summary the myfatoorah-verify-payment Edge Function
//      returns together with `paid: true`, read from our database
//      server-side. This is the authoritative source.
//   2. `order` — the order read back through the Supabase client. Only the
//      order's owner can read it, so a GUEST checkout gets nothing here.
//   3. The stash saved at checkout (below). It lives in the customer's own
//      browser and is therefore NOT trustworthy — it exists only so guest
//      orders still report a value while (1) isn't available, and it is
//      validated and expires.
// A browser pixel can always be spoofed from the console; none of this
// changes that, it only keeps honest customers' events complete and correct.

const PENDING_PREFIX = 'pixel_pending_purchase_'
const DONE_PREFIX = 'pixel_purchase_done_'
const PENDING_TTL_MS = 3 * 24 * 60 * 60 * 1000 // ignore/prune stashes older than 3 days
const MAX_ITEMS = 50

const pendingKey = (orderId) => `${PENDING_PREFIX}${orderId}`
const doneKey = (orderId) => `${DONE_PREFIX}${orderId}`

// Coerces anything (server JSON, DB order, parsed localStorage) into a clean
// { value, items } or null. Rejects non-finite / non-positive totals.
function sanitize(value, rawItems) {
  const total = Number(value)
  if (!Number.isFinite(total) || total <= 0) return null
  const items = (Array.isArray(rawItems) ? rawItems : [])
    .slice(0, MAX_ITEMS)
    .filter((i) => i && i.productId != null)
    .map((i) => {
      const quantity = Math.floor(Number(i.quantity))
      const unitPrice = Number(i.unitPrice)
      return {
        productId: String(i.productId),
        quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
        unitPrice: Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : 0,
      }
    })
  return { value: total, items }
}

function pruneStalePending() {
  const now = Date.now()
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i)
    if (!key || !key.startsWith(PENDING_PREFIX)) continue
    try {
      const saved = JSON.parse(localStorage.getItem(key))
      if (!saved || !(now - saved.savedAt < PENDING_TTL_MS)) localStorage.removeItem(key)
    } catch {
      localStorage.removeItem(key)
    }
  }
}

// Call right after the order is created, before redirecting to payment.
// Keyed by the order's own id, so it can only ever be used for that order.
export function rememberPendingPurchase(order) {
  try {
    pruneStalePending()
    localStorage.setItem(
      pendingKey(order.id),
      JSON.stringify({ value: order.total, items: order.items, savedAt: Date.now() })
    )
  } catch {
    // storage unavailable — Purchase will rely on the server/database value
  }
}

function readPending(orderId) {
  try {
    const saved = JSON.parse(localStorage.getItem(pendingKey(orderId)) || 'null')
    if (!saved || !(Date.now() - saved.savedAt < PENDING_TTL_MS)) return null
    return sanitize(saved.value, saved.items)
  } catch {
    return null
  }
}

// Fires Purchase on every platform at most once per order (per browser —
// one shared "done" marker, so a refresh or back-navigation can't double
// count on any of them) and only when a valid total is known. Callers must
// only call this once the order is confirmed paid. Returns whether the
// event was sent.
export function trackPurchase({ orderId, verified, order }) {
  if (!anyPixelLoaded()) return false

  try {
    if (localStorage.getItem(doneKey(orderId))) return false
  } catch {
    // storage unavailable — fall through and fire anyway
  }

  const data =
    sanitize(verified?.total, verified?.items) ||
    sanitize(order?.total, order?.items) ||
    readPending(orderId)
  if (!data) return false

  const numItems = totalQty(data.items)

  fb(
    'Purchase',
    {
      content_ids: data.items.map((i) => i.productId),
      content_type: 'product',
      contents: data.items.map((i) => ({
        id: i.productId,
        quantity: i.quantity,
        item_price: round(i.unitPrice),
      })),
      num_items: numItems,
      value: round(data.value),
      currency: CURRENCY,
    },
    // Same id as the server-side Purchase (Conversions API) so Meta counts one.
    { eventID: `order_${orderId}` }
  )

  snap('PURCHASE', {
    item_ids: data.items.map((i) => i.productId),
    price: round(data.value),
    currency: CURRENCY,
    number_items: numItems,
    // Same role as Meta's eventID: lets Snapchat de-duplicate this order.
    transaction_id: String(orderId),
  })

  tt(
    'CompletePayment',
    {
      contents: data.items.map((i) => ({
        content_id: i.productId,
        content_type: 'product',
        quantity: i.quantity,
        price: round(i.unitPrice),
      })),
      content_type: 'product',
      value: round(data.value),
      currency: CURRENCY,
    },
    // event_id lets TikTok de-duplicate this order.
    { event_id: `order_${orderId}` }
  )

  try {
    localStorage.setItem(doneKey(orderId), '1')
    localStorage.removeItem(pendingKey(orderId))
  } catch {
    // ignore
  }
  return true
}
