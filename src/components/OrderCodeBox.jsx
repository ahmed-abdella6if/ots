// "Your order code is A1B2C3": copy button and a link to tracking. Shown right
// after an order is placed or paid.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy } from 'lucide-react'
import { useLanguage } from '../hooks/useLanguage'

export default function OrderCodeBox({ code }) {
  const { t } = useLanguage()
  const [copied, setCopied] = useState(false)

  if (!code) return null

  function copy() {
    navigator.clipboard
      ?.writeText(code)
      .then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      })
      .catch(() => {})
  }

  return (
    <div className="rounded-2xl border border-dashed border-brand-gold/60 bg-brand-light p-4 mt-6 text-center">
      <p className="text-xs text-gray-500">{t('track.yourCode')}</p>
      <div className="flex items-center justify-center gap-3 mt-1">
        <span dir="ltr" className="text-2xl font-bold tracking-widest text-gray-900 select-all">
          {code}
        </span>
        <button
          type="button"
          onClick={copy}
          aria-label={t('order.copyOrderNumber')}
          className="flex items-center gap-1 text-xs font-medium text-gray-600 border border-gray-200 bg-white rounded-lg px-2.5 py-1.5 hover:border-brand-gold"
        >
          {copied ? <Check size={14} className="text-green-600" /> : <Copy size={14} />}
          <span aria-live="polite">{copied ? t('order.copied') : t('order.copyNumber')}</span>
        </button>
      </div>
      <p className="text-xs text-gray-500 mt-2">{t('track.saveHint')}</p>
      <Link to={`/track?code=${code}`} className="inline-block mt-3 text-sm font-medium text-brand underline">
        {t('track.title')}
      </Link>
    </div>
  )
}
