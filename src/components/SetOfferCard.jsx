// A fixed set ("pants + t-shirt for 10 instead of 14"): the pieces side by
// side, each linking to its product so the customer can pick colour and size.
// The set price applies in the cart once every piece is in it.

import { Link } from 'react-router-dom'
import { formatKWD } from '../utils/formatPrice'
import { getLocalizedName } from '../utils/localizedName'
import { useLanguage } from '../hooks/useLanguage'

export default function SetOfferCard({ set, currentProductId }) {
  const { t, language } = useLanguage()

  return (
    <div className="rounded-2xl border border-red-100 bg-red-50/50 p-4">
      <p className="text-sm font-bold text-gray-900">{t('sale.setTitle')}</p>

      <div className="flex items-start gap-2 mt-3 overflow-x-auto pb-1">
        {set.products.map((p, index) => (
          <div key={p.id} className="flex items-start gap-2 shrink-0">
            {index > 0 && <span className="text-lg font-bold text-gray-400 mt-9">+</span>}
            <Link to={`/product/${p.slug}`} className="group block w-24">
              <span className="block w-24 h-28 rounded-xl overflow-hidden bg-white border border-gray-200 group-hover:border-brand-gold transition-colors">
                {p.imageUrl && <img src={p.imageUrl} alt="" loading="lazy" className="w-full h-full object-cover" />}
              </span>
              <span className="block text-xs text-gray-700 mt-1 line-clamp-2">
                {p.quantity > 1 ? `${p.quantity} × ` : ''}
                {getLocalizedName(p, language)}
              </span>
              {p.colors.length > 0 && (
                <span className="block text-[11px] font-medium text-gray-900">
                  {t('sale.colorsOnly', { colors: p.colors.map((c) => c.name).join('، ') })}
                </span>
              )}
              {p.id === currentProductId && (
                <span className="block text-[11px] text-brand-gold">{t('sale.thisProduct')}</span>
              )}
            </Link>
          </div>
        ))}
      </div>

      <p className="flex items-baseline gap-2 mt-3">
        <span className="text-sm text-gray-500 line-through">{formatKWD(set.normalTotal, language)}</span>
        <span className="text-xl font-bold text-red-500">{formatKWD(set.price, language)}</span>
      </p>
      <p className="text-xs text-gray-500 mt-1">{t('sale.setHint')}</p>
    </div>
  )
}
