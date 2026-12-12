// Cart-display helper: loads the active quantity offers for the products in
// `items` and returns how much they save. Display only — checkout and
// createOrder() recompute this from the database.

import { useEffect, useMemo, useState } from 'react'
import { getActiveOffersForProducts } from '../services/offerService'
import { calculateOfferSavings } from '../utils/offers'

export function useOfferSavings(items) {
  const [offers, setOffers] = useState([])
  // Re-fetch only when the set of products changes, not on every quantity tick.
  const productKey = useMemo(
    () => [...new Set(items.map((i) => i.productId))].sort().join(','),
    [items]
  )

  useEffect(() => {
    let isMounted = true
    if (!productKey) {
      setOffers([])
      return
    }
    getActiveOffersForProducts(productKey.split(',')).then((o) => {
      if (isMounted) setOffers(o)
    })
    return () => {
      isMounted = false
    }
  }, [productKey])

  return useMemo(() => calculateOfferSavings(items, offers), [items, offers])
}
