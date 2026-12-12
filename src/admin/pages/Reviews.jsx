// Admin — customer reviews. The admin types in (or screenshots) reviews that
// customers sent, and chooses where each one appears:
//   - "الصفحة الرئيسية"  -> the homepage reviews section
//   - a product          -> under that product's page
// A review can show in both. Each can be hidden without deleting it.

import { useEffect, useRef, useState } from 'react'
import {
  Plus,
  Star,
  Pencil,
  Trash2,
  Loader2,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  X,
  Home,
} from 'lucide-react'
import {
  getAllReviewsAdmin,
  createReview,
  updateReview,
  setReviewActive,
  deleteReview,
} from '../../services/reviewService'
import { getProducts } from '../../services/productService'
import {
  uploadSiteAsset,
  deleteSiteAssetFile,
  getSiteAssetPathFromPublicUrl,
} from '../../services/storageService'

const MAX_IMAGE_SIZE = 5 * 1024 * 1024 // 5MB
const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

const EMPTY_FORM = {
  customerName: '',
  rating: 5,
  comment: '',
  imageUrl: null,
  productId: '',
  showOnHome: true,
  isActive: true,
  sortOrder: 0,
}

function Stars({ rating, onChange }) {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={!onChange}
          onClick={() => onChange?.(n)}
          className={onChange ? 'p-0.5' : 'p-0 cursor-default'}
          aria-label={`${n}`}
        >
          <Star size={onChange ? 22 : 14} className={n <= rating ? 'fill-brand-gold text-brand-gold' : 'text-gray-300'} />
        </button>
      ))}
    </div>
  )
}

export default function Reviews() {
  const [reviews, setReviews] = useState([])
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [editing, setEditing] = useState(null) // null = closed, 'new' or a review id
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState(null) // { type, text }
  const fileInputRef = useRef(null)
  // Files uploaded in this editing session that never got saved — removed on cancel/replace.
  const strayUploadsRef = useRef([])

  function flash(type, text) {
    setMessage({ type, text })
    setTimeout(() => setMessage(null), 4000)
  }

  async function load() {
    setLoading(true)
    setLoadError('')
    try {
      const [list, prods] = await Promise.all([getAllReviewsAdmin(), getProducts().catch(() => [])])
      setReviews(list)
      setProducts(prods)
    } catch (err) {
      console.error('Failed to load reviews:', err.message)
      setLoadError('تعذر تحميل التقييمات — تأكد انك شغلت ملف SQL الخاص بالعروض والتقييمات في Supabase')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  async function removeFile(url) {
    const path = getSiteAssetPathFromPublicUrl(url)
    if (!path) return
    try {
      await deleteSiteAssetFile(path)
    } catch (err) {
      console.error('Failed to delete review image:', err.message)
    }
  }

  function openNew() {
    strayUploadsRef.current = []
    setForm(EMPTY_FORM)
    setEditing('new')
  }

  function openEdit(review) {
    strayUploadsRef.current = []
    setForm({
      customerName: review.customerName,
      rating: review.rating,
      comment: review.comment || '',
      imageUrl: review.imageUrl,
      productId: review.productId || '',
      showOnHome: review.showOnHome,
      isActive: review.isActive,
      sortOrder: review.sortOrder,
    })
    setEditing(review.id)
  }

  function closeForm() {
    // Drop images uploaded during this session that were never saved.
    strayUploadsRef.current.forEach(removeFile)
    strayUploadsRef.current = []
    setEditing(null)
  }

  async function handleFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      flash('error', 'نوع الملف غير مدعوم، استخدم JPG او PNG او WEBP')
      return
    }
    if (file.size > MAX_IMAGE_SIZE) {
      flash('error', 'حجم الصورة اكبر من 5 ميجابايت')
      return
    }
    setUploading(true)
    try {
      const { publicUrl } = await uploadSiteAsset('reviews', file)
      // A previous image uploaded this session but never saved is now replaced.
      if (form.imageUrl && strayUploadsRef.current.includes(form.imageUrl)) {
        removeFile(form.imageUrl)
        strayUploadsRef.current = strayUploadsRef.current.filter((u) => u !== form.imageUrl)
      }
      strayUploadsRef.current.push(publicUrl)
      setForm((f) => ({ ...f, imageUrl: publicUrl }))
    } catch (err) {
      console.error('Review image upload failed:', err.message)
      flash('error', 'تعذر رفع الصورة')
    } finally {
      setUploading(false)
    }
  }

  async function handleSave(e) {
    e.preventDefault()
    if (saving) return
    if (!form.customerName.trim()) {
      flash('error', 'اكتب اسم العميل')
      return
    }
    if (!form.comment.trim() && !form.imageUrl) {
      flash('error', 'اكتب نص التقييم او ارفع صورة')
      return
    }
    if (!form.showOnHome && !form.productId) {
      flash('error', 'اختر مكان الظهور: الصفحة الرئيسية او منتج معين')
      return
    }

    setSaving(true)
    try {
      if (editing === 'new') {
        const created = await createReview(form)
        setReviews((prev) => [{ ...created, productName: products.find((p) => p.id === created.productId)?.name || null }, ...prev])
        flash('success', 'تم اضافة التقييم')
      } else {
        const before = reviews.find((r) => r.id === editing)
        const updated = await updateReview(editing, form)
        setReviews((prev) =>
          prev.map((r) =>
            r.id === editing
              ? { ...updated, productName: products.find((p) => p.id === updated.productId)?.name || null }
              : r
          )
        )
        // The old image was replaced or removed — delete the file.
        if (before?.imageUrl && before.imageUrl !== updated.imageUrl) removeFile(before.imageUrl)
        flash('success', 'تم حفظ التعديلات')
      }
      // Saved: its image is no longer a stray upload.
      strayUploadsRef.current = strayUploadsRef.current.filter((u) => u !== form.imageUrl)
      closeForm()
    } catch (err) {
      console.error('Failed to save review:', err.message)
      flash('error', 'تعذر حفظ التقييم')
    } finally {
      setSaving(false)
    }
  }

  async function handleToggle(review) {
    try {
      await setReviewActive(review.id, !review.isActive)
      setReviews((prev) => prev.map((r) => (r.id === review.id ? { ...r, isActive: !r.isActive } : r)))
    } catch (err) {
      console.error('Failed to toggle review:', err.message)
      flash('error', 'تعذر تغيير الحالة')
    }
  }

  async function handleDelete(review) {
    if (!window.confirm(`حذف تقييم "${review.customerName}"؟`)) return
    try {
      await deleteReview(review.id)
      setReviews((prev) => prev.filter((r) => r.id !== review.id))
      if (review.imageUrl) removeFile(review.imageUrl)
      flash('success', 'تم حذف التقييم')
    } catch (err) {
      console.error('Failed to delete review:', err.message)
      flash('error', 'تعذر حذف التقييم')
    }
  }

  const inputClass =
    'w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-brand-gold'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">التقييمات</h2>
          <p className="text-sm text-gray-500 mt-0.5">
            ضيف تقييمات العملاء (نص او صورة)، واختار تظهر في الصفحة الرئيسية او تحت منتج معين.
          </p>
        </div>
        <button
          onClick={openNew}
          className="flex items-center gap-1.5 bg-brand text-white rounded-xl px-4 py-2.5 text-sm font-medium hover:opacity-90"
        >
          <Plus size={16} />
          <span>تقييم جديد</span>
        </button>
      </div>

      {message && (
        <div
          className={`flex items-center gap-2 text-sm rounded-xl px-4 py-3 ${
            message.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'
          }`}
        >
          {message.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{message.text}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 rounded-2xl bg-gray-50 animate-pulse" />
          ))}
        </div>
      ) : loadError ? (
        <p className="text-sm text-red-500 bg-red-50 rounded-xl px-4 py-3">{loadError}</p>
      ) : reviews.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-12 bg-white rounded-2xl border border-gray-100">
          لا توجد تقييمات بعد — اضغط «تقييم جديد» لاضافة اول تقييم
        </p>
      ) : (
        <ul className="space-y-3">
          {reviews.map((review) => (
            <li
              key={review.id}
              className={`flex gap-4 bg-white rounded-2xl border border-gray-100 shadow-sm p-4 ${
                review.isActive ? '' : 'opacity-55'
              }`}
            >
              {review.imageUrl && (
                <img src={review.imageUrl} alt="" className="w-16 h-16 rounded-xl object-cover object-top shrink-0 border border-gray-100" />
              )}
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p className="font-medium text-gray-900 text-sm">{review.customerName}</p>
                  <Stars rating={review.rating} />
                </div>
                {review.comment && <p className="text-sm text-gray-600 mt-1 line-clamp-2">{review.comment}</p>}
                <div className="flex flex-wrap gap-2 mt-2 text-xs">
                  {review.showOnHome && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-light text-brand">
                      <Home size={11} /> الصفحة الرئيسية
                    </span>
                  )}
                  {review.productName && (
                    <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">منتج: {review.productName}</span>
                  )}
                  {!review.isActive && <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">مخفي</span>}
                </div>
              </div>
              <div className="flex items-start gap-0.5 shrink-0">
                <button
                  onClick={() => handleToggle(review)}
                  className="p-2 text-gray-500 hover:text-brand-gold"
                  title={review.isActive ? 'اخفاء' : 'اظهار'}
                >
                  {review.isActive ? <Eye size={16} /> : <EyeOff size={16} />}
                </button>
                <button onClick={() => openEdit(review)} className="p-2 text-gray-500 hover:text-brand-gold" title="تعديل">
                  <Pencil size={16} />
                </button>
                <button onClick={() => handleDelete(review)} className="p-2 text-gray-400 hover:text-red-500" title="حذف">
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={closeForm} />
          <form
            onSubmit={handleSave}
            className="relative bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-gray-900">{editing === 'new' ? 'تقييم جديد' : 'تعديل التقييم'}</h3>
              <button type="button" onClick={closeForm} className="p-1.5 text-gray-400 hover:text-gray-700">
                <X size={18} />
              </button>
            </div>

            <label className="block">
              <span className="block text-xs text-gray-500 mb-1">اسم العميل</span>
              <input
                value={form.customerName}
                onChange={(e) => setForm((f) => ({ ...f, customerName: e.target.value }))}
                className={inputClass}
                maxLength={60}
              />
            </label>

            <div>
              <span className="block text-xs text-gray-500 mb-1">التقييم</span>
              <Stars rating={form.rating} onChange={(n) => setForm((f) => ({ ...f, rating: n }))} />
            </div>

            <label className="block">
              <span className="block text-xs text-gray-500 mb-1">نص التقييم (اختياري لو رفعت صورة)</span>
              <textarea
                value={form.comment}
                onChange={(e) => setForm((f) => ({ ...f, comment: e.target.value }))}
                rows={3}
                className={inputClass}
              />
            </label>

            <div>
              <span className="block text-xs text-gray-500 mb-1">صورة (مثلا سكرين شوت رسالة العميل) — اختياري</span>
              {form.imageUrl && (
                <div className="relative w-fit mb-2">
                  <img src={form.imageUrl} alt="" className="max-h-40 rounded-xl border border-gray-100" />
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, imageUrl: null }))}
                    className="absolute -top-2 -left-2 w-6 h-6 rounded-full bg-white shadow flex items-center justify-center text-gray-500 hover:text-red-500"
                    title="ازالة الصورة"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}
              <input ref={fileInputRef} type="file" accept={ACCEPTED_IMAGE_TYPES.join(',')} onChange={handleFile} className="hidden" />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="flex items-center gap-1.5 border border-gray-200 rounded-xl px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-60"
              >
                {uploading ? <Loader2 size={15} className="animate-spin" /> : <UploadCloud size={15} />}
                <span>{form.imageUrl ? 'استبدال الصورة' : 'رفع صورة'}</span>
              </button>
            </div>

            <div className="space-y-2 rounded-xl bg-gray-50 p-3">
              <p className="text-xs font-medium text-gray-700">مكان الظهور</p>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={form.showOnHome}
                  onChange={(e) => setForm((f) => ({ ...f, showOnHome: e.target.checked }))}
                  className="accent-brand-gold"
                />
                الصفحة الرئيسية
              </label>
              <label className="block">
                <span className="block text-xs text-gray-500 mb-1">تحت منتج معين (اختياري)</span>
                <select
                  value={form.productId}
                  onChange={(e) => setForm((f) => ({ ...f, productId: e.target.value }))}
                  className={inputClass}
                >
                  <option value="">— بدون —</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block">
              <span className="block text-xs text-gray-500 mb-1">الترتيب (الاصغر يظهر اولا)</span>
              <input
                type="number"
                value={form.sortOrder}
                onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))}
                className={`${inputClass} w-28`}
              />
            </label>

            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                className="accent-brand-gold"
              />
              ظاهر للعملاء
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={closeForm} className="px-4 py-2 text-sm rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50">
                الغاء
              </button>
              <button
                type="submit"
                disabled={saving || uploading}
                className="flex items-center gap-1.5 bg-brand text-white rounded-xl px-5 py-2 text-sm font-medium hover:opacity-90 disabled:opacity-60"
              >
                {saving && <Loader2 size={15} className="animate-spin" />}
                <span>حفظ</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
