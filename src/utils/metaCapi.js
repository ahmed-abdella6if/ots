// Browser side of the Meta Conversions API: for ViewContent, AddToCart and
// InitiateCheckout the same event goes to the pixel and to our own server
// route (/api/meta-capi) with one shared event_id, so Meta counts it once.
// Also sends the server copy when an ad blocker stops the pixel.
//
// No access token here — it lives only in the server's environment.

const ENDPOINT = '/api/meta-capi'

let trackingUser = {}

/** Logged-in customer's contact details (hashed on the server) for match quality. */
export function setTrackingUser(user) {
  trackingUser = user || {}
}

export function newEventId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

function readCookie(name) {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : ''
}

/**
 * Meta's browser identifiers. _fbp/_fbc are set by the pixel; if _fbc isn't
 * there yet but the visitor arrived from an ad (?fbclid=), build it the way
 * Meta documents.
 */
export function getMetaContext() {
  try {
    let fbc = readCookie('_fbc')
    if (!fbc) {
      const fbclid = new URLSearchParams(window.location.search).get('fbclid')
      if (fbclid) fbc = `fb.1.${Date.now()}.${fbclid}`
    }
    return { fbp: readCookie('_fbp'), fbc, sourceUrl: window.location.href }
  } catch {
    return { fbp: '', fbc: '', sourceUrl: '' }
  }
}

/** Fire-and-forget: tracking must never slow down or break the storefront. */
export function sendServerEvent(eventName, eventId, { value, items, contentName }) {
  try {
    const sourceUrl = window.location.href
    const send = () => {
      const { fbp, fbc } = getMetaContext()
      fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          eventName,
          eventId,
          sourceUrl,
          value,
          items,
          contentName,
          fbp,
          fbc,
          user: trackingUser,
        }),
      }).catch(() => {})
    }
    // On a first visit the pixel may not have set _fbp yet; give it a moment.
    if (readCookie('_fbp')) send()
    else setTimeout(send, 1500)
  } catch {
    // ignore
  }
}
