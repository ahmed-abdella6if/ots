// Server-side Meta Purchase (Conversions API), sent through the store's Vercel
// route (/api/meta-purchase), which holds the Meta access token.
//
// Called by the payment functions once MyFatoorah has confirmed an order is
// paid. Like notifyNewOrder, it is isolated: any failure is logged and
// swallowed so it can never affect the payment result.
//
// Once per order: order_tracking.meta_purchase_sent_at is claimed with an
// atomic "update ... where it is null" before sending, and released again if
// the send fails so a later verify/webhook call can retry.
//
// Secrets: CAPI_SHARED_SECRET (required), META_CAPI_ENDPOINT (optional).

import { adminClient } from './supabaseAdmin.ts'

const DEFAULT_ENDPOINT = 'https://www.otskuwait.com/api/meta-purchase'

/** Saves the customer's browser context for the later Purchase. Never throws. */
export async function saveOrderTracking(
  req: Request,
  orderId: string,
  tracking: { fbp?: unknown; fbc?: unknown; sourceUrl?: unknown } | undefined
): Promise<void> {
  try {
    const text = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 1000) : null)
    const { error } = await adminClient()
      .from('order_tracking')
      .upsert({
        order_id: orderId,
        fbp: text(tracking?.fbp),
        fbc: text(tracking?.fbc),
        source_url: text(tracking?.sourceUrl),
        client_ip: text(req.headers.get('x-forwarded-for')?.split(',')[0].trim()),
        user_agent: text(req.headers.get('user-agent')),
      })
    if (error) console.error('saveOrderTracking failed:', error.message)
  } catch (err) {
    console.error('saveOrderTracking failed:', (err as Error).message)
  }
}

/**
 * @param createIfMissing pass true only when this call is the one that just
 * flipped the order to paid. Otherwise only orders that already have a
 * tracking row are sent, so revisiting an old order never reports a late sale.
 */
export async function sendMetaPurchase(orderId: string, createIfMissing = false): Promise<void> {
  try {
    const secret = Deno.env.get('CAPI_SHARED_SECRET')
    if (!secret) return
    const supabase = adminClient()

    if (createIfMissing) {
      await supabase.from('order_tracking').upsert({ order_id: orderId }, { ignoreDuplicates: true })
    }

    const { data: claimed, error: claimError } = await supabase
      .from('order_tracking')
      .update({ meta_purchase_sent_at: new Date().toISOString() })
      .eq('order_id', orderId)
      .is('meta_purchase_sent_at', null)
      .select('fbp, fbc, client_ip, user_agent, source_url')
    if (claimError) throw new Error(claimError.message)
    if (!claimed || claimed.length === 0) return // already sent (or not tracked)

    let sent = false
    try {
      const [{ data: order }, { data: items }] = await Promise.all([
        supabase
          .from('orders')
          .select('total, payment_status, customer_name, customer_email, customer_phone')
          .eq('id', orderId)
          .maybeSingle(),
        supabase.from('order_items').select('product_id, quantity, unit_price').eq('order_id', orderId),
      ])
      if (!order || order.payment_status !== 'paid') return

      const context = claimed[0]
      const res = await fetch(Deno.env.get('META_CAPI_ENDPOINT') || DEFAULT_ENDPOINT, {
        method: 'POST',
        headers: { 'x-capi-secret': secret, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          value: Number(order.total),
          items: (items || []).map((i: { product_id: string; quantity: number; unit_price: number | string }) => ({
            productId: i.product_id,
            quantity: i.quantity,
            unitPrice: Number(i.unit_price),
          })),
          sourceUrl: context.source_url,
          customer: {
            fullName: order.customer_name,
            email: order.customer_email,
            phone: order.customer_phone,
          },
          context: {
            fbp: context.fbp,
            fbc: context.fbc,
            clientIp: context.client_ip,
            userAgent: context.user_agent,
          },
        }),
        signal: AbortSignal.timeout(8000),
      })
      // Only our route's {ok:true} counts — a 200 page from anywhere else must not.
      const text = await res.text()
      sent = res.ok && /"ok"\s*:\s*true/.test(text)
      if (!sent) console.error('meta-purchase responded', res.status, text.slice(0, 300))
    } finally {
      // Release the claim so the next verify/webhook call retries.
      if (!sent) {
        await supabase.from('order_tracking').update({ meta_purchase_sent_at: null }).eq('order_id', orderId)
      }
    }
  } catch (err) {
    console.error('sendMetaPurchase failed:', (err as Error).message)
  }
}
