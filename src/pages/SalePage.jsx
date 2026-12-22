// "Sale" page: every active product with a discounted price or a quantity
// offer. It is a virtual category — nothing to create in the admin; setting a
// discount or adding an offer on a product is what lists it here.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import ProductCard from '../components/ProductCard'
import SetOfferCard from '../components/SetOfferCard'
import { getActiveSets } from '../services/offerService'
import { getSaleProducts } from '../services/productService'
import { useLanguage } from '../hooks/useLanguage'

export default function SalePage() {
  const { t } = useLanguage()
  const [products, setProducts] = useState([])
  const [sets, setSets] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    let isMounted = true
    // Sets load on their own: a failure there never hides the products.
    getActiveSets().then((list) => isMounted && setSets(list))
    getSaleProducts()
      .then((list) => {
        if (isMounted) setProducts(list)
      })
      .catch((err) => {
        console.error('Failed to load sale products:', err.message)
        if (isMounted) setError(true)
      })
      .finally(() => {
        if (isMounted) setLoading(false)
      })
    return () => {
      isMounted = false
    }
  }, [])

  return (
    <div className="max-w-6xl mx-auto px-4 py-10">
      <nav className="flex items-center gap-1.5 text-xs text-gray-400 mb-6">
        <Link to="/" className="hover:text-brand-gold transition-colors">
          {t('nav.home')}
        </Link>
        <ChevronLeft size={12} />
        <span className="text-gray-600">{t('nav.sale')}</span>
      </nav>

      <div className="mb-8">
        <h1 className="text-2xl font-bold text-red-500">{t('nav.sale')}</h1>
        <p className="text-sm text-gray-500 mt-2 max-w-2xl">{t('sale.subtitle')}</p>
      </div>

      {sets.length > 0 && (
        <div className="grid sm:grid-cols-2 gap-4 mb-8">
          {sets.map((set) => (
            <SetOfferCard key={set.id} set={set} />
          ))}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="rounded-2xl overflow-hidden border border-gray-100">
              <div className="aspect-[3/4] bg-gray-100 animate-pulse" />
              <div className="p-4 space-y-2">
                <div className="h-3.5 w-2/3 rounded bg-gray-100 animate-pulse" />
                <div className="h-3.5 w-1/3 rounded bg-gray-100 animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="py-16 text-center">
          <p className="text-sm text-red-500">{t('category.loadError')}</p>
        </div>
      ) : products.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-sm text-gray-400">{t('sale.noProducts')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  )
}
