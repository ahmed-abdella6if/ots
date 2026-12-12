// Customer reviews block — used on the homepage and under a product.
// Renders nothing when there are no reviews, so an empty section never shows.
// Each review can be a written comment, a screenshot (tap to enlarge), or both.

import { useState } from 'react'
import { Star, X } from 'lucide-react'
import { useLanguage } from '../hooks/useLanguage'

function Stars({ rating }) {
  return (
    <div className="flex gap-0.5" role="img" aria-label={`${rating}/5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={14}
          className={n <= rating ? 'fill-brand-gold text-brand-gold' : 'text-gray-200'}
        />
      ))}
    </div>
  )
}

export default function ReviewsSection({ reviews, title, className = '' }) {
  const { t } = useLanguage()
  const [zoomUrl, setZoomUrl] = useState(null)

  if (!reviews || reviews.length === 0) return null

  return (
    <section className={className}>
      <h2 className="text-xl font-bold text-gray-900 mb-5">{title}</h2>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {reviews.map((review) => (
          <article key={review.id} className="rounded-2xl border border-gray-100 bg-white p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <p className="font-medium text-gray-900 text-sm truncate">{review.customerName}</p>
              <Stars rating={review.rating} />
            </div>

            {review.comment && (
              <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">{review.comment}</p>
            )}

            {review.imageUrl && (
              <button
                type="button"
                onClick={() => setZoomUrl(review.imageUrl)}
                className="rounded-xl overflow-hidden bg-gray-50 border border-gray-100"
              >
                <img
                  src={review.imageUrl}
                  alt=""
                  loading="lazy"
                  className="w-full max-h-64 object-cover object-top"
                />
              </button>
            )}
          </article>
        ))}
      </div>

      {zoomUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setZoomUrl(null)} />
          <div className="relative bg-white rounded-2xl overflow-hidden max-w-md w-full max-h-[85vh] flex flex-col">
            <button
              onClick={() => setZoomUrl(null)}
              className="absolute top-3 left-3 z-10 w-8 h-8 rounded-full bg-white/90 flex items-center justify-center text-gray-600 hover:text-gray-900 shadow"
              aria-label={t('reviews.close')}
            >
              <X size={16} />
            </button>
            <div className="overflow-y-auto">
              <img src={zoomUrl} alt="" className="w-full h-auto" />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
