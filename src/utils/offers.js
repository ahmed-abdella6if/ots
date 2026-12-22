// Quantity-offer pricing ("3 pieces for 5 KWD"), shared by the product page,
// cart, checkout and createOrder() so the maths exists exactly once.
//
// An offer is { productId, quantity, price } (one product) or
// { productIds, quantity, price } (mix-and-match: any pieces from those
// products): `quantity` pieces cost `price` in total. Offers over the same set
// of products are priced together, picking the cheapest combination (bundles +
// remaining pieces at normal price). A piece is used by one bundle at most, so
// an offer can only ever lower the price.
//
// A fixed set is { isSet: true, items: [{ productId, quantity }], price }: every
// listed product is needed, in that quantity, to get the set price.
//
// In sets and mix offers, a product can be limited to certain colors:
// items[].colorIds / colorNames. Empty = any color.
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
 * @returns {{ costCents: number, bundles: Map<number, number>, used: Set<number> }}
 * bundles: tier quantity -> times used; used: positions (in the most-expensive-
 * first order) of the pieces that went into a bundle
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
  const used = new Set()
  for (let i = n; i > 0; ) {
    const tier = pick[i]
    if (tier) {
      bundles.set(tier.quantity, (bundles.get(tier.quantity) || 0) + 1)
      for (let k = i - tier.quantity; k < i; k++) used.add(k)
      i -= tier.quantity
    } else {
      i -= 1
    }
  }
  return { costCents: cost[n], bundles, used }
}

/** Is this piece's color one the offer allows for its product? */
function colorFits(rule, unit) {
  if (!rule?.colorIds?.length) return true
  // Reordered cart lines may only know the color's name.
  return unit.colorId ? rule.colorIds.includes(unit.colorId) : !!rule.colorNames?.includes(unit.colorName)
}

/** Offers that cover exactly the same products (and colors), as tiers of one group. */
function groupOffers(offers) {
  const groups = new Map()
  const sets = []
  for (const o of offers) {
    if (o.isSet) {
      const items = (o.items || []).filter((i) => i.productId && i.quantity >= 1)
      if (items.length && Number(o.price) >= 0) {
        const ids = new Set(items.map((i) => i.productId))
        sets.push({ ids, accepts: (u) => ids.has(u.productId), items, priceCents: toCents(o.price), price: Number(o.price) })
      }
      continue
    }
    const quantity = Math.floor(Number(o.quantity))
    if (!(quantity >= 2) || !(Number(o.price) >= 0)) continue
    const ids = [...new Set(o.productIds?.length ? o.productIds : [o.productId])].filter(Boolean).sort()
    if (ids.length === 0) continue
    const rules = new Map((o.items || []).filter((i) => i.colorIds?.length).map((i) => [i.productId, i]))
    const key = ids.map((id) => `${id}:${[...(rules.get(id)?.colorIds || [])].sort().join('|')}`).join(',')
    const group = groups.get(key) || { ids: new Set(ids), rules, tiers: new Map() }
    const priceCents = toCents(o.price)
    const existing = group.tiers.get(quantity)
    if (!existing || priceCents < existing.priceCents) {
      group.tiers.set(quantity, { quantity, priceCents, price: Number(o.price) })
    }
    groups.set(key, group)
  }
  return [
    ...[...groups.values()].map((g) => ({
      ids: g.ids,
      accepts: (u) => g.ids.has(u.productId) && colorFits(g.rules.get(u.productId), u),
      tiers: [...g.tiers.values()],
    })),
    ...sets,
  ]
}

/** The pieces one set would take from `remaining` and what it saves, or null. */
function takeSet(remaining, set) {
  const pieces = []
  for (const item of set.items) {
    const found = remaining
      .filter((u) => u.productId === item.productId && colorFits(item, u))
      .slice(0, item.quantity)
    if (found.length < item.quantity) return null
    pieces.push(...found)
  }
  const saving = pieces.reduce((s, u) => s + u.cents, 0) - set.priceCents
  return saving > 0 ? { saving, pieces } : null
}

function appliedSet(set, times) {
  return { productId: null, productIds: [...set.ids], quantity: set.items.reduce((s, i) => s + i.quantity, 0), price: set.price, times }
}

function appliedOffer(group, tier, times) {
  const productIds = [...group.ids]
  return {
    productId: productIds.length === 1 ? productIds[0] : null,
    productIds,
    quantity: tier.quantity,
    price: tier.price,
    times,
  }
}

/** Prices the groups one after another, each taking pieces the earlier ones left. */
function priceInOrder(units, groups) {
  let remaining = units // most expensive first
  let savedCents = 0
  const applied = []
  for (const group of groups) {
    if (group.items) {
      let times = 0
      for (let match = takeSet(remaining, group); match; match = takeSet(remaining, group)) {
        savedCents += match.saving
        times++
        const taken = new Set(match.pieces)
        remaining = remaining.filter((u) => !taken.has(u))
      }
      if (times) applied.push(appliedSet(group, times))
      continue
    }
    const eligible = remaining.filter(group.accepts)
    if (eligible.length === 0) continue
    const { costCents, bundles, used } = cheapestCost(eligible.map((u) => u.cents), group.tiers)
    const saving = eligible.reduce((s, u) => s + u.cents, 0) - costCents
    if (saving <= 0) continue
    savedCents += saving
    for (const [quantity, times] of bundles) {
      applied.push(appliedOffer(group, group.tiers.find((t) => t.quantity === quantity), times))
    }
    const taken = new Set([...used].map((i) => eligible[i]))
    remaining = remaining.filter((u) => !taken.has(u))
  }
  return { savedCents, applied }
}

/** Repeatedly takes whichever single bundle saves the most right now. */
function priceBestBundleFirst(units, groups) {
  let remaining = units
  let savedCents = 0
  const applied = []
  for (;;) {
    let best = null
    for (const group of groups) {
      if (group.items) {
        const match = takeSet(remaining, group)
        if (match && (!best || match.saving > best.saving)) best = { ...match, group }
        continue
      }
      const eligible = remaining.filter(group.accepts)
      for (const tier of group.tiers) {
        if (eligible.length < tier.quantity) continue
        const pieces = eligible.slice(0, tier.quantity)
        const saving = pieces.reduce((s, u) => s + u.cents, 0) - tier.priceCents
        if (saving > 0 && (!best || saving > best.saving)) best = { saving, pieces, group, tier }
      }
    }
    if (!best) return { savedCents, applied }
    savedCents += best.saving
    applied.push(best.group.items ? appliedSet(best.group, 1) : appliedOffer(best.group, best.tier, 1))
    const taken = new Set(best.pieces)
    remaining = remaining.filter((u) => !taken.has(u))
  }
}

function permutations(list) {
  if (list.length <= 1) return [list]
  return list.flatMap((item, i) =>
    permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [item, ...rest])
  )
}

/**
 * Total saving the offers give on a list of cart lines.
 *
 * @param {Array<{ productId: string, quantity: number, unitPrice: number }>} lines
 * @param {Array<{ productId?: string, productIds?: string[], quantity: number, price: number }>} offers
 * @returns {{ amount: number, applied: Array<{ productId: string|null, productIds: string[], quantity: number, price: number, times: number }> }}
 */
export function calculateOfferSavings(lines, offers) {
  const none = { amount: 0, applied: [] }
  if (!lines?.length || !offers?.length) return none

  const groups = groupOffers(offers)

  // Every piece in the cart that some offer covers, whatever its colour/size.
  const units = []
  for (const line of lines) {
    const qty = Math.max(0, Math.floor(Number(line.quantity) || 0))
    if (!qty || !groups.some((g) => g.ids.has(line.productId))) continue
    const cents = toCents(line.unitPrice)
    const { productId, colorId, colorName } = line
    for (let i = 0; i < qty; i++) units.push({ productId, colorId, colorName, cents })
  }
  if (units.length === 0) return none
  units.sort((a, b) => b.cents - a.cents)

  // When a product is in more than one offer, the order in which offers take
  // pieces matters, so try the sensible ones and keep the customer's best.
  const active = groups.filter((g) => units.some((u) => g.ids.has(u.productId)))
  const overlapping = active.some((a, i) =>
    active.slice(i + 1).some((b) => [...a.ids].some((id) => b.ids.has(id)))
  )
  let candidates
  if (!overlapping) candidates = [priceInOrder(units, active)]
  else {
    const orders =
      active.length <= 5
        ? permutations(active)
        : [active, [...active].reverse(), [...active].sort((a, b) => b.ids.size - a.ids.size)]
    candidates = [...orders.map((o) => priceInOrder(units, o)), priceBestBundleFirst(units, active)]
  }

  const best = candidates.reduce((a, b) => (b.savedCents > a.savedCents ? b : a))
  if (best.savedCents <= 0) return none
  return { amount: fromCents(best.savedCents), applied: best.applied }
}

/**
 * For the product page: how much one bundle saves versus buying the pieces
 * one by one at `unitPrice`. Negative/zero means the offer is not a saving.
 */
export function bundleSaving(offer, unitPrice) {
  return fromCents(toCents(unitPrice) * offer.quantity - toCents(offer.price))
}
