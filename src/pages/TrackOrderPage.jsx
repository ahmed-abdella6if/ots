// "Track your order" (/track): order code + phone number, no account needed.

import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Loader2, PackageSearch } from 'lucide-react'
import OrderStatusTimeline from '../components/OrderStatusTimeline'
import { trackOrder } from '../services/trackingService'
import { useLanguage } from '../hooks/useLanguage'
import { formatKWD } from '../utils/formatPrice'

const inputClass =
  'w-full rounded-xl border border-gray-200 px-3 py-3 text-base outline-none focus:border-brand-gold focus:ring-2 focus:ring-brand-gold/40'

export default function TrackOrderPage() {
  const { t, language } = useLanguage()
  const [searchParams] = useSearchParams()
  const [code, setCode] = useState((searchParams.get('code') || '').toUpperCase())
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [order, setOrder] = useState(null)
  const [message, setMessage] = useState('') // translation key

  async function handleSubmit(e) {
    e.preventDefault()
    setOrder(null)
    if (!code.trim() || !phone.trim()) {
      setMessage('track.fillBoth')
      return
    }
    setMessage('')
    setBusy(true)
    try {
      const found = await trackOrder(code.trim(), phone.trim())
      if (found) setOrder(found)
      else setMessage('track.notFound')
    } catch (err) {
      console.error('Failed to track order:', err.message)
      setMessage('track.error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-12">
      <div className="text-center">
        <div className="w-14 h-14 rounded-2xl bg-brand-light flex items-center justify-center mx-auto text-brand-gold">
          <PackageSearch size={26} />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mt-4">{t('track.title')}</h1>
        <p className="text-sm text-gray-500 mt-2">{t('track.subtitle')}</p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-4">
        <label className="block">
          <span className="block text-sm font-medium text-gray-700 mb-1.5">{t('order.orderNumber')}</span>
          <input
            dir="ltr"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="A1B2C3"
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={20}
            className={`${inputClass} tracking-widest`}
          />
        </label>
        <label className="block">
          <span className="block text-sm font-medium text-gray-700 mb-1.5">{t('track.phone')}</span>
          <input
            dir="ltr"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="9999 8888"
            maxLength={20}
            className={inputClass}
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="w-full flex items-center justify-center gap-2 bg-brand text-white rounded-xl px-4 py-3 text-sm font-medium hover:opacity-90 disabled:opacity-60"
        >
          {busy && <Loader2 size={16} className="animate-spin" />}
          {t('track.submit')}
        </button>
      </form>

      {message && (
        <p role="alert" className="mt-4 text-sm text-center text-red-600 bg-red-50 rounded-xl px-3 py-3">
          {t(message)}
        </p>
      )}

      {order && (
        <section className="mt-8 space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">
              {t('order.placedOn', {
                date: new Date(order.createdAt).toLocaleDateString(language === 'en' ? 'en-GB' : 'ar-KW'),
              })}
            </p>
            <span dir="ltr" className="text-sm font-bold tracking-widest text-gray-900">
              {order.code}
            </span>
          </div>

          <OrderStatusTimeline status={order.orderStatus} />

          <div className="bg-white border border-gray-100 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-500">{t('track.payment')}</span>
              <span
                className={`font-medium ${order.paymentStatus === 'paid' ? 'text-green-600' : 'text-amber-600'}`}
              >
                {t(`track.pay.${order.paymentStatus}`)}
              </span>
            </div>

            <ul className="border-t border-gray-100 pt-3 space-y-2">
              {order.items.map((item, index) => (
                <li key={index} className="flex items-start justify-between gap-3 text-sm">
                  <span className="text-gray-700">
                    {item.name}
                    {(item.colorName || item.sizeName) && (
                      <span className="text-gray-400">
                        {' '}
                        ({[item.colorName, item.sizeName].filter(Boolean).join(' / ')})
                      </span>
                    )}
                    <span className="text-gray-400"> × {item.quantity}</span>
                  </span>
                  <span className="shrink-0 text-gray-900">{formatKWD(item.lineTotal, language)}</span>
                </li>
              ))}
            </ul>

            <dl className="border-t border-gray-100 pt-3 space-y-1.5 text-sm">
              {Number(order.discountAmount) > 0 && (
                <div className="flex justify-between text-green-600">
                  <dt>{t('order.discount')}</dt>
                  <dd>- {formatKWD(order.discountAmount, language)}</dd>
                </div>
              )}
              <div className="flex justify-between text-gray-500">
                <dt>{t('order.shipping')}</dt>
                <dd>
                  {Number(order.shippingCost) > 0 ? formatKWD(order.shippingCost, language) : t('order.freeShipping')}
                </dd>
              </div>
              <div className="flex justify-between text-base font-bold text-gray-900">
                <dt>{t('order.total')}</dt>
                <dd>{formatKWD(order.total, language)}</dd>
              </div>
            </dl>
          </div>
        </section>
      )}
    </div>
  )
}
