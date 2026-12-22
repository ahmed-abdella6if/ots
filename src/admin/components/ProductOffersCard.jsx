// Admin — quantity offers for one product ("3 pieces for 5 KWD"). Lives on the
// product's Colors & Sizes page, next to the size chart card.
//
// Each offer is saved immediately. A product can have several (e.g. 2 for 3.5,
// 3 for 5); at checkout the customer automatically gets the cheapest
// combination. Offers only ever lower the price — an offer that costs more than
// buying the pieces one by one is flagged and simply never applies.

import { useEffect, useState } from 'react'
import { Tag, Loader2, Plus, Trash2, ToggleLeft, ToggleRight } from 'lucide-react'
import {
  getOffersForProductAdmin,
  createOffer,
  setOfferActive,
  deleteOffer,
} from '../../services/offerService'
import { formatKWD } from '../../utils/formatPrice'

export default function ProductOffersCard({ product, onSuccess, onError }) {
  const [offers, setOffers] = useState([])
  const [loading, setLoading] = useState(true)
  const [missingTable, setMissingTable] = useState(false)
  const [quantity, setQuantity] = useState('')
  const [price, setPrice] = useState('')
  const [busy, setBusy] = useState(false)

  const normalPrice =
    product.hasDiscount && product.discountPrice != null ? product.discountPrice : product.basePrice

  useEffect(() => {
    let isMounted = true
    getOffersForProductAdmin(product.id)
      .then((rows) => isMounted && setOffers(rows))
      .catch((err) => {
        console.error('Failed to load offers:', err.message)
        // Almost certainly the SQL migration hasn't been run yet.
        if (isMounted) setMissingTable(true)
      })
      .finally(() => isMounted && setLoading(false))
    return () => {
      isMounted = false
    }
  }, [product.id])

  async function handleAdd(e) {
    e.preventDefault()
    const qty = Math.floor(Number(quantity))
    const total = Number(price)
    if (!Number.isFinite(qty) || qty < 2) {
      onError('عدد القطع في العرض لازم يكون 2 او اكثر')
      return
    }
    if (!Number.isFinite(total) || total < 0 || price === '') {
      onError('ادخل سعر صحيح للعرض')
      return
    }
    if (offers.some((o) => o.quantity === qty)) {
      onError(`يوجد عرض ${qty} قطع بالفعل لهذا المنتج، احذفه او عدله اولا`)
      return
    }

    setBusy(true)
    try {
      const created = await createOffer({
        productId: product.id,
        quantity: qty,
        price: Math.round(total * 100) / 100,
      })
      setOffers((prev) => [...prev, created].sort((a, b) => a.quantity - b.quantity))
      setQuantity('')
      setPrice('')
      onSuccess('تم اضافة العرض')
    } catch (err) {
      console.error('Failed to create offer:', err.message)
      onError('تعذر اضافة العرض')
    } finally {
      setBusy(false)
    }
  }

  async function handleToggle(offer) {
    setBusy(true)
    try {
      const updated = await setOfferActive(offer.id, !offer.isActive)
      setOffers((prev) => prev.map((o) => (o.id === offer.id ? updated : o)))
      onSuccess(updated.isActive ? 'تم تفعيل العرض' : 'تم ايقاف العرض')
    } catch (err) {
      console.error('Failed to toggle offer:', err.message)
      onError('تعذر تغيير حالة العرض')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(offer) {
    if (!window.confirm(`حذف عرض ${offer.quantity} قطع؟`)) return
    setBusy(true)
    try {
      await deleteOffer(offer.id)
      setOffers((prev) => prev.filter((o) => o.id !== offer.id))
      onSuccess('تم حذف العرض')
    } catch (err) {
      console.error('Failed to delete offer:', err.message)
      onError('تعذر حذف العرض')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
      <div className="flex items-center gap-2">
        <Tag size={18} className="text-brand-gold" />
        <h3 className="font-bold text-gray-900">عروض الكمية</h3>
      </div>
      <p className="text-xs text-gray-500">
        مثال: 3 قطع بسعر 5 د.ك. العميل يحصل على العرض تلقائيا لما يشتري هذه الكمية (من اي لون او مقاس)،
        والباقي بسعر القطعة العادي. المنتج اللي عليه عرض شغال يظهر تلقائيا في قسم التخفيضات. السعر الحالي
        للقطعة: {formatKWD(normalPrice)}
      </p>

      {loading ? (
        <div className="h-10 rounded bg-gray-50 animate-pulse" />
      ) : missingTable ? (
        <p className="text-sm text-amber-700 bg-amber-50 rounded-xl px-3 py-2">
          جدول العروض غير موجود بعد — شغّل ملف SQL الخاص بالعروض والتقييمات في Supabase اولا.
        </p>
      ) : (
        <>
          {offers.length === 0 ? (
            <p className="text-sm text-gray-400">لا توجد عروض لهذا المنتج</p>
          ) : (
            <ul className="space-y-2">
              {offers.map((offer) => {
                const normalTotal = Math.round(normalPrice * offer.quantity * 100) / 100
                const saving = Math.round((normalTotal - offer.price) * 100) / 100
                return (
                  <li
                    key={offer.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                      offer.isActive ? 'border-gray-200' : 'border-gray-100 bg-gray-50 opacity-60'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-medium text-gray-800">
                        {offer.quantity} قطع بـ {formatKWD(offer.price)}
                      </p>
                      {saving > 0 ? (
                        <p className="text-xs text-green-600">توفير {formatKWD(saving)} مقارنة بالشراء المنفصل</p>
                      ) : (
                        <p className="text-xs text-amber-600">
                          هذا العرض لا يوفر شيئا (سعره مساوي او اعلى من الشراء المنفصل) — لن يُطبَّق
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggle(offer)}
                        disabled={busy}
                        className="p-2 text-gray-500 hover:text-brand-gold disabled:opacity-40"
                        title={offer.isActive ? 'ايقاف العرض' : 'تفعيل العرض'}
                      >
                        {offer.isActive ? <ToggleRight size={22} className="text-green-600" /> : <ToggleLeft size={22} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(offer)}
                        disabled={busy}
                        className="p-2 text-gray-400 hover:text-red-500 disabled:opacity-40"
                        title="حذف"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          <form onSubmit={handleAdd} className="flex flex-wrap items-end gap-3 pt-1">
            <label className="block">
              <span className="block text-xs text-gray-500 mb-1">عدد القطع</span>
              <input
                type="number"
                min="2"
                step="1"
                inputMode="numeric"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="6"
                className="w-24 rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-brand-gold"
              />
            </label>
            <label className="block">
              <span className="block text-xs text-gray-500 mb-1">السعر الاجمالي (د.ك)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="5.00"
                className="w-32 rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-brand-gold"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="flex items-center gap-1.5 bg-brand text-white rounded-xl px-4 py-2 text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-60"
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>اضافة عرض</span>
            </button>
          </form>
        </>
      )}
    </div>
  )
}
