// Admin — offers over several products, in two kinds:
//   mix:  "any 6 pieces from these products for 5 KWD"
//   set:  "this pants + this t-shirt for 10 KWD" (all of them are needed)
// The customer picks colour and size as usual and the cart applies the price
// automatically. Offers for a single product stay on the product's own page.

import { useEffect, useState } from 'react'
import { Plus, Pencil, Trash2, Loader2, ToggleLeft, ToggleRight, AlertCircle, CheckCircle2 } from 'lucide-react'
import { getBundlesAdmin, saveBundle, setBundleActive, deleteBundle } from '../../services/offerService'
import { getProducts } from '../../services/productService'
import { formatKWD } from '../../utils/formatPrice'

const EMPTY_FORM = { id: null, name: '', isSet: true, quantity: '6', price: '', productIds: [], pieces: {}, colors: {} }

const unitPrice = (p) => Number(p.hasDiscount && p.discountPrice != null ? p.discountPrice : p.basePrice)

export default function Bundles() {
  const [bundles, setBundles] = useState([])
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [form, setForm] = useState(null) // null = form closed
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null) // { ok, text }

  async function reload() {
    setBundles(await getBundlesAdmin())
  }

  useEffect(() => {
    let isMounted = true
    Promise.all([getBundlesAdmin(), getProducts()])
      .then(([rows, list]) => {
        if (!isMounted) return
        setBundles(rows)
        setProducts(list)
      })
      .catch((err) => {
        console.error('Failed to load mix offers:', err.message)
        if (isMounted) setLoadError(true)
      })
      .finally(() => isMounted && setLoading(false))
    return () => {
      isMounted = false
    }
  }, [])

  const selected = form ? products.filter((p) => form.productIds.includes(p.id)) : []
  const quantity = Math.floor(Number(form?.quantity))
  const piecesOf = (id) => Math.max(1, Math.floor(Number(form?.pieces[id])) || 1)
  const setTotal = selected.reduce((s, p) => s + unitPrice(p) * piecesOf(p.id), 0)
  const setPieces = selected.reduce((s, p) => s + piecesOf(p.id), 0)
  const cheapest = selected.length ? Math.min(...selected.map(unitPrice)) : 0
  const dearest = selected.length ? Math.max(...selected.map(unitPrice)) : 0
  const term = search.trim().toLowerCase()
  const visible = products.filter(
    (p) => !term || `${p.name} ${p.nameEn || ''} ${p.categoryName}`.toLowerCase().includes(term)
  )

  function openForm(bundle) {
    setNotice(null)
    setSearch('')
    setForm(
      bundle
        ? {
            id: bundle.id,
            name: bundle.name,
            isSet: bundle.isSet,
            pieces: Object.fromEntries(bundle.items.map((i) => [i.productId, String(i.quantity)])),
            colors: Object.fromEntries(bundle.items.map((i) => [i.productId, i.colorIds])),
            quantity: String(bundle.quantity),
            price: String(bundle.price),
            productIds: bundle.productIds,
          }
        : EMPTY_FORM
    )
  }

  function toggleProduct(id) {
    setForm((f) => ({
      ...f,
      productIds: f.productIds.includes(id) ? f.productIds.filter((x) => x !== id) : [...f.productIds, id],
    }))
  }

  function toggleColor(productId, colorId) {
    setForm((f) => {
      const current = f.colors[productId] || []
      const next = current.includes(colorId) ? current.filter((c) => c !== colorId) : [...current, colorId]
      return { ...f, colors: { ...f.colors, [productId]: next } }
    })
  }

  async function handleSave(e) {
    e.preventDefault()
    const price = Number(form.price)
    const fail = (text) => setNotice({ ok: false, text })
    if (!form.isSet && !(quantity >= 2)) return fail('عدد القطع لازم يكون 2 او اكثر')
    if (form.price === '' || !Number.isFinite(price) || price < 0) return fail('ادخل سعر صحيح للعرض')
    if (form.productIds.length === 0) return fail('اختر منتج واحد على الاقل')
    if (form.isSet && setPieces < 2) return fail('الطقم لازم يكون قطعتين على الاقل')
    if (form.isSet && price >= setTotal) return fail('سعر الطقم لازم يكون اقل من سعر القطع منفصلة')

    setBusy(true)
    try {
      await saveBundle({
        id: form.id,
        name: form.name,
        isSet: form.isSet,
        quantity,
        price: Math.round(price * 100) / 100,
        items: form.productIds.map((productId) => ({
          productId,
          quantity: piecesOf(productId),
          colorIds: form.colors[productId] || [],
        })),
      })
      setForm(null)
      setNotice({ ok: true, text: 'تم حفظ العرض' })
      await reload()
    } catch (err) {
      console.error('Failed to save mix offer:', err.message)
      fail(
        /color_ids/.test(err.message)
          ? 'شغّل ملف SQL الخاص بالالوان في Supabase اولا'
          : 'تعذر حفظ العرض'
      )
    } finally {
      setBusy(false)
    }
  }

  async function run(action, successText) {
    setBusy(true)
    try {
      await action()
      await reload()
      setNotice({ ok: true, text: successText })
    } catch (err) {
      console.error('Mix offer action failed:', err.message)
      setNotice({ ok: false, text: 'تعذر تنفيذ العملية' })
    } finally {
      setBusy(false)
    }
  }

  const inputClass =
    'w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-brand-gold'

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900">المكس والاطقم</h2>
          <p className="text-sm text-gray-500 mt-1">
            طقم: منتجات مع بعض بسعر واحد (بنطلون + تيشيرت بـ 10). مكس: اي عدد من منتجات تختارها (اي 6 بـ 5).
          </p>
        </div>
        {!form && !loadError && (
          <button
            type="button"
            onClick={() => openForm(null)}
            className="flex items-center gap-1.5 bg-brand text-white rounded-xl px-4 py-2 text-sm font-medium hover:opacity-90"
          >
            <Plus size={15} />
            عرض جديد
          </button>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className={`flex items-center gap-2 text-sm rounded-xl px-3 py-2.5 ${
            notice.ok ? 'text-green-700 bg-green-50' : 'text-red-600 bg-red-50'
          }`}
        >
          {notice.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{notice.text}</span>
        </div>
      )}

      {form && (
        <form onSubmit={handleSave} noValidate className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
          <h3 className="font-bold text-gray-900">{form.id ? 'تعديل العرض' : 'عرض جديد'}</h3>

          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="نوع العرض">
            {[
              { value: true, label: 'طقم ثابت' },
              { value: false, label: 'مكس' },
            ].map((type) => (
              <button
                key={type.label}
                type="button"
                role="radio"
                aria-checked={form.isSet === type.value}
                onClick={() => setForm({ ...form, isSet: type.value })}
                className={`px-4 py-2 rounded-full text-sm border ${
                  form.isSet === type.value ? 'bg-brand text-white border-brand' : 'border-gray-200 text-gray-600'
                }`}
              >
                {type.label}
              </button>
            ))}
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="block text-xs text-gray-500 mb-1">اسم العرض (اختياري، لك فقط)</span>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
            </label>
            {!form.isSet && (
              <label className="block">
                <span className="block text-xs text-gray-500 mb-1">عدد القطع</span>
                <input type="number" min="2" step="1" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className={inputClass} />
              </label>
            )}
            <label className="block">
              <span className="block text-xs text-gray-500 mb-1">السعر الاجمالي (د.ك)</span>
              <input type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className={inputClass} />
            </label>
          </div>

          <div>
            <p className="text-sm font-medium text-gray-700 mb-1.5">المنتجات ({form.productIds.length} مختارة)</p>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم او التصنيف"
              aria-label="بحث عن منتج"
              className={inputClass}
            />
            <ul className="mt-2 max-h-80 overflow-y-auto rounded-xl border border-gray-100 divide-y divide-gray-50">
              {visible.map((p) => (
                <li key={p.id}>
                  <label className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-gray-50">
                    <input type="checkbox" checked={form.productIds.includes(p.id)} onChange={() => toggleProduct(p.id)} className="accent-brand" />
                    <span className="w-10 h-10 shrink-0 rounded-lg overflow-hidden bg-gray-100">
                      {p.imageUrl && <img src={p.imageUrl} alt="" loading="lazy" className="w-full h-full object-cover" />}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm text-gray-800 truncate">{p.name}</span>
                      <span className="block text-xs text-gray-400">
                        {p.categoryName} · {formatKWD(unitPrice(p))}
                        {!p.isActive && ' · غير نشط'}
                      </span>
                    </span>
                  </label>
                  {form.productIds.includes(p.id) && p.colors.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2.5 ps-9">
                      <span className="text-xs text-gray-400">
                        {(form.colors[p.id] || []).length ? 'الالوان المختارة فقط:' : 'كل الالوان — اضغط لتحديد لون:'}
                      </span>
                      {p.colors.map((c) => {
                        const on = (form.colors[p.id] || []).includes(c.id)
                        return (
                          <button
                            key={c.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => toggleColor(p.id, c.id)}
                            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
                              on ? 'border-brand bg-brand text-white' : 'border-gray-200 text-gray-600'
                            }`}
                          >
                            <span
                              className="w-3 h-3 rounded-full border border-black/10"
                              style={{ backgroundColor: c.hexCode || '#e5e5e5' }}
                            />
                            {c.name}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </li>
              ))}
              {visible.length === 0 && <li className="px-3 py-4 text-sm text-gray-400 text-center">لا توجد منتجات</li>}
            </ul>
          </div>

          {form.isSet && selected.length > 0 && (
            <div className="rounded-xl border border-gray-100 p-3 space-y-2">
              <p className="text-sm font-medium text-gray-700">قطع الطقم</p>
              {selected.map((p) => (
                <label key={p.id} className="flex items-center gap-3 text-sm text-gray-700">
                  <span className="flex-1 min-w-0 truncate">{p.name}</span>
                  <span className="text-xs text-gray-400">{formatKWD(unitPrice(p))}</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    aria-label={`العدد من ${p.name}`}
                    value={form.pieces[p.id] ?? '1'}
                    onChange={(e) => setForm({ ...form, pieces: { ...form.pieces, [p.id]: e.target.value } })}
                    className="w-20 rounded-lg border border-gray-200 px-2 py-1.5 text-sm"
                  />
                </label>
              ))}
              <p className="text-xs text-gray-500">
                سعرهم منفصلين: {formatKWD(setTotal)}
                {form.price !== '' && Number(form.price) < setTotal && (
                  <span className="text-green-600"> — العميل يوفر {formatKWD(setTotal - Number(form.price))}</span>
                )}
              </p>
            </div>
          )}

          {!form.isSet && selected.length > 0 && quantity >= 2 && (
            <p className="text-xs text-gray-500">
              سعر {quantity} قطع بدون العرض: من {formatKWD(cheapest * quantity)} الى {formatKWD(dearest * quantity)}.
              {form.price !== '' && Number(form.price) >= cheapest * quantity && (
                <span className="block text-amber-600 mt-1">
                  سعر العرض اعلى من او يساوي ارخص {quantity} قطع، فلن يطبق على العميل في هذه الحالة.
                </span>
              )}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setForm(null)} disabled={busy} className="px-4 py-2 rounded-xl text-sm border border-gray-200 text-gray-600 hover:bg-gray-50">
              الغاء
            </button>
            <button type="submit" disabled={busy} className="flex items-center gap-2 bg-brand text-white rounded-xl px-4 py-2 text-sm font-medium hover:opacity-90 disabled:opacity-60">
              {busy && <Loader2 size={15} className="animate-spin" />}
              حفظ العرض
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-20 rounded-2xl bg-gray-100 animate-pulse" />
      ) : loadError ? (
        <p className="text-sm text-amber-700 bg-amber-50 rounded-xl px-3 py-2">
          تعذر تحميل العروض. اذا لم تشغل ملف SQL الخاص بعروض المكس في Supabase، شغله اولا.
        </p>
      ) : bundles.length === 0 ? (
        !form && <p className="text-sm text-gray-400">لا توجد عروض مكس بعد</p>
      ) : (
        <ul className="space-y-2">
          {bundles.map((b) => (
            <li
              key={b.id}
              className={`flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border border-gray-100 shadow-sm px-4 py-3 ${b.isActive ? '' : 'opacity-60'}`}
            >
              <div>
                <p className="text-sm font-medium text-gray-800">
                  {b.name ? `${b.name} — ` : ''}
                  {b.isSet ? `طقم بـ ${formatKWD(b.price)} بدل ${formatKWD(b.normalTotal)}` : `مكس ${b.quantity} قطع بـ ${formatKWD(b.price)}`}
                </p>
                <p className="text-xs text-gray-400">
                  {b.isSet ? b.products.map((p) => p.name).join(' + ') : `${b.productIds.length} منتجات`}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => setBundleActive(b.id, !b.isActive), b.isActive ? 'تم ايقاف العرض' : 'تم تفعيل العرض')}
                  className="p-2 text-gray-500 disabled:opacity-40"
                  title={b.isActive ? 'ايقاف العرض' : 'تفعيل العرض'}
                >
                  {b.isActive ? <ToggleRight size={22} className="text-green-600" /> : <ToggleLeft size={22} />}
                </button>
                <button type="button" disabled={busy} onClick={() => openForm(b)} className="p-2 text-gray-400 hover:text-brand-gold disabled:opacity-40" title="تعديل">
                  <Pencil size={16} />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => window.confirm('حذف هذا العرض؟') && run(() => deleteBundle(b.id), 'تم حذف العرض')}
                  className="p-2 text-gray-400 hover:text-red-500 disabled:opacity-40"
                  title="حذف"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
