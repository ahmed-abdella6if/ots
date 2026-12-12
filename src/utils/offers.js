// Quantity-offer pricing ("3 pieces for 5 KWD"), shared by the product page,
// cart, checkout and createOrder() so the maths exists exactly once.
//
// An offer is { productId, quantity, price }: `quantity` pieces of that
// product cost `price` in total. A product can have several offers; for any
// cart quantity we pick the cheapest way to price it (bundles + the remaining
// pieces at their normal price), so an offer can only ever lower the price.
//
// Everything is done in integer fils-of-a-dinar-hundredths ("cents") to avoid
// float drift; the store rounds to 2 decimals everywhere.

const toCents = (n) => Math.round((Number(n) || 0) * 100)
const fromCents = (c) => c / 100

/**
 * Cheapest price for `unitCents` (one entry per piece, normal price each).
 * Pieces are taken most-expensive-first, so bundles absorb the priciest ones.
 * @param {number[]} unitCents
 * @param {Array<{ quantity: number, priceCents: number }>} tiers
 * @returns {{ costCents: number, bundles: Map<number, number> }} bundles: tier quantity -> times used
 */
function cheapestCost(unitCents, tiers) {
  const sorted = [...unitCents].sort((a, b) => b - a)
  const n = sorted.length
  const cost = new Array(n + 1).fill(0)
  const pick = new Array(n + 1).fill(null) // tier used to reach i, or null = single piece
  for (let i = 1; i <= n; i++) {
    cost[i] = cost[i - 1] + sorted[i - 1]
    for (const tier of tiers) {
      if (tier.quantity > i) continue
      const candidate = cost[i - tier.quantity] + tier.priceCents
      if (candidate < cost[i]) {
        cost[i] = candidate
        pick[i] = tier
      }
    }
  }
  const bundles = new Map()
  for (let i = n; i > 0; ) {
    const tier = pick[i]
    if (tier) {
      bundles.set(tier.quantity, (bundles.get(tier.quantity) || 0) + 1)
      i -= tier.quantity
    } else {
      i -= 1
    }
  }
  return { costCents: cost[n], bundles }
}

/**
 * Total saving the offers give on a list of cart lines.
 *
 * @param {Array<{ productId: string, quantity: number, unitPrice: number }>} lines
 * @param {Array<{ productId: string, quantity: number, price: number }>} offers
 * @returns {{ amount: number, applied: Array<{ productId: string, quantity: number, price: number, times: number }> }}
 */
export function calculateOfferSavings(lines, offers) {
  const none = { amount: 0, applied: [] }
  if (!lines?.length || !offers?.length) return none

  const offersByProduct = new Map()
  for (const o of offers) {
    const quantity = Math.floor(Number(o.quantity))
    if (!(quantity >= 2) || !(Number(o.price) >= 0)) continue
    const list = offersByProduct.get(o.productId) || []
    list.push({ quantity, priceCents: toCents(o.price), price: Number(o.price) })
    offersByProduct.set(o.productId, list)
  }
  if (offersByProduct.size === 0) return none

  // Every piece of a product in the cart, whatever its colour/size line.
  const unitsByProduct = new Map()
  for (const line of lines) {
    const qty = Math.max(0, Math.floor(Number(line.quantity) || 0))
    if (!qty || !offersByProduct.has(line.productId)) continue
    const units = unitsByProduct.get(line.productId) || []
    const cents = toCents(line.unitPrice)
    for (let i = 0; i < qty; i++) units.push(cents)
    unitsByProduct.set(line.productId, units)
  }

  let savedCents = 0
  const applied = []
  for (const [productId, units] of unitsByProduct) {
    const normalCents = units.reduce((s, c) => s + c, 0)
    const { costCents, bundles } = cheapestCost(units, offersByProduct.get(productId))
    const saving = normalCents - costCents
    if (saving <= 0) continue
    savedCents += saving
    for (const [quantity, times] of bundles) {
      const tier = offersByProduct.get(productId).find((t) => t.quantity === quantity)
      applied.push({ productId, quantity, price: tier.price, times })
    }
  }

  return { amount: fromCents(savedCents), applied }
}

/**
 * For the product page: how much one bundle saves versus buying the pieces
 * one by one at `unitPrice`. Negative/zero means the offer is not a saving.
 */
export function bundleSaving(offer, unitPrice) {
  return fromCents(toCents(unitPrice) * offer.quantity - toCents(offer.price))
}
