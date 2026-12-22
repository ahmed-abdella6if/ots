// Customer product detail page: color-aware image gallery, color/size
// selection, live availability resolved from the existing product_variants
// structure (Stage 8 — reused as-is, no new variant system), quantity, and
// Add to Cart wired to the shared CartContext.
//
// Variant resolution notes (see supabase/schema.sql, product_variants):
// a variant row always has BOTH a color_id and size_id (both NOT NULL), so
// stock is only ever tracked once a product has both colors AND sizes AND
// an admin has created that color+size combination as a variant.
//
// UNLIMITED STOCK BY DEFAULT (see migration
// 20260907143000_unlimited_stock_and_color_toggle.sql): a color+size
// combination with NO matching variant row is always purchasable, with no
// stock cap — variants are an opt-in way to track/cap stock for specific
// combos, not a requirement for every one. The one thing that overrides
// this is a color being marked out of stock as a whole
// (product.colors[].isActive === false, toggled in the admin Products >
// Variants page) — that blocks every size under that color, without the
// admin having to create a zero-stock variant for each size individually.
// Sizes work the same way (product.sizes[].isActive === false).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ImageOff, Minus, Plus, Check, ChevronLeft, Ruler, X, Tag } from 'lucide-react'
import NotFoundPage from './NotFoundPage'
import ReviewsSection from '../components/ReviewsSection'
import { getActiveOffersForProducts } from '../services/offerService'
import { getProductReviews } from '../services/reviewService'
import { bundleSaving } from '../utils/offers'
import SetOfferCard from '../components/SetOfferCard'
import { useProductPage } from '../hooks/useProducts'
import { useCart } from '../hooks/useCart'
import { trackViewContent, trackAddToCart } from '../utils/tracking'
import { useLanguage } from '../hooks/useLanguage'
import { getLocalizedName } from '../utils/localizedName'
import { formatKWD } from '../utils/formatPrice'

const DEFAULT_MAX_QUANTITY = 10

// Static sizing-guide images (public/sizing-guides/), keyed by the
// category's slug (see categories.slug). Both men's categories (داخلي and
// ملابس خارجي) share the men's chart.
const SIZE_GUIDE_BY_CATEGORY_SLUG = {
  awlad: '/sizing-guides/boys.jpeg',
  banat: '/sizing-guides/girls.jpeg',
  rijali: '/sizing-guides/men.jpeg',
  'rjaly-mlabs-kharjy': '/sizing-guides/men.jpeg',
  nisai: '/sizing-guides/women.jpeg',
}

function GallerySkeleton() {
  return <div className="aspect-[3/4] rounded-2xl bg-gray-100 animate-pulse" />
}

function SizeGuideModal({ imageUrl, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white rounded-2xl overflow-hidden max-w-md w-full max-h-[85vh] flex flex-col">
        <button
          onClick={onClose}
          className="absolute top-3 left-3 z-10 w-8 h-8 rounded-full bg-white/90 flex items-center justify-center text-gray-600 hover:text-gray-900 transition-colors shadow"
          aria-label="close"
        >
          <X size={16} />
        </button>
        <div className="overflow-y-auto">
          <img src={imageUrl} alt="" className="w-full h-auto" />
        </div>
      </div>
    </div>
  )
}

export default function ProductPage() {
  const { slug } = useParams()
  const { product, loading, error, notFound } = useProductPage(slug)
  const { addItem } = useCart()
  const { t, dir, language } = useLanguage()
  // STAGE 30 (bilingual names) — resolved display name for this product in
  // the active language (products.name_ar/name_en, with the legacy `name`
  // column as a last-resort fallback — see localizedName.js).
  const displayName = product ? getLocalizedName(product, language) : ''
  const categoryDisplayName = product?.category ? getLocalizedName(product.category, language) : ''

  const [selectedColorId, setSelectedColorId] = useState(null)
  const [selectedSizeId, setSelectedSizeId] = useState(null)
  const [activeImageId, setActiveImageId] = useState(null)
  const [quantity, setQuantity] = useState(1)
  const [justAdded, setJustAdded] = useState(false)
  const [showSizeGuide, setShowSizeGuide] = useState(false)
  // Per-product chart (admin: Colors & Sizes page) wins over the category
  // default; the admin can also hide the chart for a product entirely.
  const sizeGuideUrl = product?.hideSizeChart
    ? null
    : product?.sizeChartUrl || (product?.category?.slug ? SIZE_GUIDE_BY_CATEGORY_SLUG[product.category.slug] : null)

  // Quantity offers ("3 pieces for X") and admin-added reviews for this
  // product. Both quietly stay empty if there are none.
  const [offers, setOffers] = useState([])
  const [reviews, setReviews] = useState([])
  const productId = product?.id
  useEffect(() => {
    setOffers([])
    setReviews([])
    if (!productId) return
    let isMounted = true
    getActiveOffersForProducts([productId]).then((o) => isMounted && setOffers(o))
    getProductReviews(productId).then((r) => isMounted && setReviews(r))
    return () => {
      isMounted = false
    }
  }, [productId])

  // NOTE: every hook below runs unconditionally on every render (Rules of
  // Hooks) — branching on loading/error/notFound only happens in the JSX
  // return further down, never before a hook call.

  const hasColors = product?.colors.length > 0
  const hasSizes = product?.sizes.length > 0

  // Reset selection when the product itself changes (new slug navigated to),
  // and auto-pick when there's only a single color/size option.
  useEffect(() => {
    if (!product) return
    setSelectedColorId(product.colors.length === 1 ? product.colors[0].id : null)
    setSelectedSizeId(product.sizes.length === 1 ? product.sizes[0].id : null)
    setQuantity(1)
    setJustAdded(false)
  }, [product])

  const selectedVariant = useMemo(() => {
    if (!product) return null
    return (
      product.variants.find(
        (v) =>
          (!hasColors || v.colorId === selectedColorId) &&
          (!hasSizes || v.sizeId === selectedSizeId)
      ) || null
    )
  }, [product, hasColors, hasSizes, selectedColorId, selectedSizeId])

  // Whether a given color+size combo can be added to cart: a variant row
  // with 0 (or no) stock blocks it; no variant row at all means unlimited
  // stock, so it's available. `sizeId` may be null for a colors-only
  // product (product_variants always needs both, so no variant will ever
  // match — always available, same as before).
  const comboHasStock = useCallback(
    (colorId, sizeId) => {
      if (!product) return true
      // A size switched off in the admin is unavailable for every color.
      if (hasSizes && sizeId && product.sizes.find((s) => s.id === sizeId)?.isActive === false) return false
      const variant = product.variants.find(
        (v) => (!hasColors || v.colorId === colorId) && (!hasSizes || v.sizeId === sizeId)
      )
      return !variant || variant.stockQuantity > 0
    },
    [product, hasColors, hasSizes]
  )

  // A color is offered unless it's been switched off entirely (regardless
  // of size), or every one of its sizes is individually out of stock via an
  // explicit variant. Sizes are scoped to whichever color is currently
  // selected (or across all still-active colors if none is selected yet).
  const colorAvailable = useMemo(() => {
    if (!product) return () => true
    const map = {}
    for (const c of product.colors) {
      if (c.isActive === false) {
        map[c.id] = false
        continue
      }
      map[c.id] = hasSizes
        ? product.sizes.some((s) => comboHasStock(c.id, s.id))
        : comboHasStock(c.id, null)
    }
    return (id) => map[id] ?? true
  }, [product, hasSizes, comboHasStock])

  const sizeAvailable = useMemo(() => {
    if (!product) return () => true
    const map = {}
    for (const s of product.sizes) {
      if (selectedColorId) {
        map[s.id] = comboHasStock(selectedColorId, s.id)
      } else {
        map[s.id] = hasColors
          ? product.colors.some((c) => c.isActive !== false && comboHasStock(c.id, s.id))
          : comboHasStock(null, s.id)
      }
    }
    return (id) => map[id] ?? true
  }, [product, hasColors, selectedColorId, comboHasStock])

  // Gallery: prefer images tagged with the selected color, fall back to
  // general (color_id null) images, then to whatever images exist at all.
  const displayImages = useMemo(() => {
    if (!product) return []
    if (selectedColorId) {
      const colorSpecific = product.images.filter((img) => img.colorId === selectedColorId)
      if (colorSpecific.length > 0) return colorSpecific
    }
    const general = product.images.filter((img) => img.colorId === null)
    return general.length > 0 ? general : product.images
  }, [product, selectedColorId])

  const primaryImage = displayImages.find((img) => img.isPrimary) || displayImages[0] || null

  useEffect(() => {
    setActiveImageId(primaryImage?.id ?? null)
  }, [primaryImage?.id])

  const activeImage = displayImages.find((img) => img.id === activeImageId) || primaryImage

  const maxQuantity = selectedVariant ? selectedVariant.stockQuantity : DEFAULT_MAX_QUANTITY

  useEffect(() => {
    setQuantity((q) => Math.max(1, Math.min(q, maxQuantity || 1)))
  }, [maxQuantity])

  // Meta Pixel ViewContent — once per product viewed.
  useEffect(() => {
    if (!product) return
    trackViewContent({
      id: product.id,
      name: product.name,
      category: product.category?.name,
      price: product.hasDiscount && product.discountPrice != null ? product.discountPrice : product.basePrice,
    })
  }, [product])

  if (notFound) return <NotFoundPage />

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-10 grid lg:grid-cols-2 gap-10">
        <GallerySkeleton />
        <div className="space-y-4">
          <div className="h-7 w-2/3 rounded bg-gray-100 animate-pulse" />
          <div className="h-5 w-1/3 rounded bg-gray-100 animate-pulse" />
          <div className="h-24 w-full rounded bg-gray-100 animate-pulse" />
        </div>
      </div>
    )
  }

  if (error || !product) {
    return (
      <div className="max-w-md mx-auto px-4 py-24 text-center">
        <p className="text-sm text-red-500">{t('product.loadError')}</p>
      </div>
    )
  }

  const unitPrice =
    selectedVariant?.priceOverride ??
    (product.hasDiscount && product.discountPrice != null ? product.discountPrice : product.basePrice)

  const needsColor = hasColors
  const needsSize = hasSizes

  const selectedColorInactive =
    hasColors && !!selectedColorId && product.colors.find((c) => c.id === selectedColorId)?.isActive === false

  // Out of stock means either: the selected color has been switched off
  // entirely, or there's a specific variant for this combo and its stock is
  // 0. No matching variant at all is NOT out of stock — see the file header
  // note (unlimited by default).
  const selectedSizeInactive =
    hasSizes && !!selectedSizeId && product.sizes.find((s) => s.id === selectedSizeId)?.isActive === false

  const isOutOfStock =
    selectedColorInactive || selectedSizeInactive || (selectedVariant != null && selectedVariant.stockQuantity <= 0)

  const readyToAdd =
    (!needsColor || !!selectedColorId) && (!needsSize || !!selectedSizeId) && !isOutOfStock

  function handleAddToCart() {
    if (!readyToAdd) return

    addItem(
      {
        productId: product.id,
        productSlug: product.slug,
        variantId: selectedVariant?.id || null,
        name: product.name,
        nameAr: product.nameAr,
        nameEn: product.nameEn,
        imageUrl: primaryImage?.imageUrl || null,
        unitPrice,
        colorId: selectedColorId,
        colorName: product.colors.find((c) => c.id === selectedColorId)?.name || null,
        sizeId: selectedSizeId,
        sizeName: product.sizes.find((s) => s.id === selectedSizeId)?.name || null,
        maxStock: selectedVariant?.stockQuantity ?? null,
      },
      quantity
    )

    trackAddToCart({ id: product.id, name: product.name, price: unitPrice, quantity })

    setJustAdded(true)
    setTimeout(() => setJustAdded(false), 2000)
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-10">
      {product.category && (
        <nav className="flex items-center gap-1.5 text-xs text-gray-400 mb-6">
          <Link to="/" className="hover:text-brand-gold transition-colors">
            {t('nav.home')}
          </Link>
          <ChevronLeft size={12} />
          <Link to={`/category/${product.category.slug}`} className="hover:text-brand-gold transition-colors">
            {categoryDisplayName}
          </Link>
          <ChevronLeft size={12} />
          <span className="text-gray-600">{displayName}</span>
        </nav>
      )}

      <div className="grid lg:grid-cols-2 gap-10">
        {/* معرض الصور */}
        <div className="max-w-sm mx-auto lg:mx-0">
          <div className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-gray-50">
            {activeImage ? (
              <img src={activeImage.imageUrl} alt={displayName} className="w-full h-full object-contain p-2" />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                <ImageOff size={36} className="text-gray-300" />
                {/* STAGE 31 — optional message when a product genuinely has
                    zero images at all (rare: displayImages already falls
                    back color-specific -> general -> any image, so this
                    only shows when none of those exist). */}
                {selectedColorId && (
                  <p className="text-xs text-gray-400">{t('product.noImagesForColor')}</p>
                )}
              </div>
            )}
            {product.isBestseller && (
              <span className={`absolute top-3 ${dir === 'rtl' ? 'right-3' : 'left-3'} bg-brand text-white text-xs font-medium px-2.5 py-1 rounded-full`}>
                {t('home.bestSellers')}
              </span>
            )}
            {product.hasDiscount && (
              <span className={`absolute top-3 ${dir === 'rtl' ? 'left-3' : 'right-3'} bg-red-500 text-white text-xs font-medium px-2.5 py-1 rounded-full`}>
                {t('home.discountPrefix')}
              </span>
            )}
          </div>

          {displayImages.length > 1 && (
            <div className="flex gap-3 mt-4 overflow-x-auto pb-1">
              {displayImages.map((img) => (
                <button
                  key={img.id}
                  onClick={() => setActiveImageId(img.id)}
                  className={`w-16 h-20 rounded-lg overflow-hidden shrink-0 border-2 transition-colors ${
                    activeImage?.id === img.id ? 'border-brand-gold' : 'border-transparent'
                  }`}
                  aria-label={t('product.viewImage')}
                >
                  <img src={img.imageUrl} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* التفاصيل */}
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{displayName}</h1>

          <div className="flex items-center gap-3 mt-3">
            {product.hasDiscount && product.discountPrice != null ? (
              <>
                <span className="text-sm text-gray-400 line-through">{formatKWD(product.basePrice, language)}</span>
                <span className="text-xl font-bold text-red-500">{formatKWD(unitPrice, language)}</span>
              </>
            ) : (
              <span className="text-xl font-bold text-red-500">{formatKWD(unitPrice, language)}</span>
            )}
          </div>

          {/* عروض الكمية */}
          {offers.some((o) => !o.isSet) && (
            <div className="mt-5 rounded-xl border border-dashed border-brand-gold/60 bg-brand-light p-3.5">
              <p className="flex items-center gap-1.5 text-sm font-bold text-brand mb-2">
                <Tag size={14} className="text-brand-gold" />
                {t('product.offersTitle')}
              </p>
              <ul className="space-y-1.5">
                {offers.filter((o) => !o.productIds).map((offer) => {
                  const saving = bundleSaving(offer, unitPrice)
                  return (
                    <li key={offer.id} className="flex items-center justify-between gap-3 text-sm text-gray-700">
                      <span>
                        {t('product.offerLine', { count: offer.quantity, price: formatKWD(offer.price, language) })}
                      </span>
                      {saving > 0 && (
                        <span className="text-xs font-medium text-green-600">
                          {t('product.offerSave', { amount: formatKWD(saving, language) })}
                        </span>
                      )}
                    </li>
                  )
                })}
                {/* عروض المكس — pieces can be mixed across the listed products */}
                {offers.filter((o) => o.productIds && !o.isSet).map((offer) => (
                  <li key={offer.id} className="text-sm text-gray-700">
                    <span>
                      {t('product.mixOfferLine', { count: offer.quantity, price: formatKWD(offer.price, language) })}
                    </span>
                    {offer.products.find((p) => p.id === product.id)?.colors.length > 0 && (
                      <span className="block text-xs font-medium text-gray-900 mt-0.5">
                        {t('sale.colorsOnly', {
                          colors: offer.products.find((p) => p.id === product.id).colors.map((c) => c.name).join('، '),
                        })}
                      </span>
                    )}
                    <div className="flex gap-2 overflow-x-auto pt-2 pb-1">
                      {offer.products
                        .filter((p) => p.id !== product.id)
                        .map((p) => (
                          <Link
                            key={p.id}
                            to={`/product/${p.slug}`}
                            title={[getLocalizedName(p, language), ...p.colors.map((c) => c.name)].join(' — ')}
                            aria-label={getLocalizedName(p, language)}
                            className="w-14 h-[72px] shrink-0 rounded-lg overflow-hidden border border-gray-200 bg-white hover:border-brand-gold transition-colors"
                          >
                            {p.imageUrl && <img src={p.imageUrl} alt="" className="w-full h-full object-cover" />}
                          </Link>
                        ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* الاطقم — buy these together for one price */}
          {offers.filter((o) => o.isSet && o.price < o.normalTotal).map((set) => (
            <div key={set.id} className="mt-4">
              <SetOfferCard set={set} currentProductId={product.id} />
            </div>
          ))}

          {product.description && (
            <p className="text-sm text-gray-600 mt-5 leading-relaxed whitespace-pre-line">{product.description}</p>
          )}

          {product.material && (
            <p className="text-sm text-gray-500 mt-3">
              <span className="text-gray-400">{t('product.material')}: </span>
              {product.material}
            </p>
          )}

          {/* الألوان */}
          {hasColors && (
            <div className="mt-6">
              <p className="text-sm font-medium text-gray-800 mb-2.5">{t('product.color')}</p>
              <div className="flex flex-wrap gap-2.5">
                {product.colors.map((color) => {
                  const available = colorAvailable(color.id)
                  const selected = selectedColorId === color.id
                  return (
                    <button
                      key={color.id}
                      onClick={() => available && setSelectedColorId(color.id)}
                      disabled={!available}
                      title={color.name}
                      className={`relative w-9 h-9 rounded-full border-2 flex items-center justify-center transition-colors ${
                        selected ? 'border-brand-gold' : 'border-gray-200'
                      } ${!available ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      <span
                        className="w-6 h-6 rounded-full border border-black/10"
                        style={{ backgroundColor: color.hexCode || '#e5e5e5' }}
                      />
                      {!available && (
                        <span
                          className="absolute w-0.5 h-8 bg-gray-500 rotate-45 pointer-events-none"
                          aria-hidden="true"
                        />
                      )}
                      {selected && (
                        <Check
                          size={12}
                          className="absolute -bottom-1 -left-1 bg-brand-gold text-white rounded-full p-0.5"
                        />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* المقاسات */}
          {hasSizes && (
            <div className="mt-6">
              <div className="flex items-center justify-between mb-2.5">
                <p className="text-sm font-medium text-gray-800">{t('product.size')}</p>
                {sizeGuideUrl && (
                  <button
                    type="button"
                    onClick={() => setShowSizeGuide(true)}
                    className="flex items-center gap-1 text-xs text-brand-gold hover:opacity-80 transition-opacity"
                  >
                    <Ruler size={13} />
                    {t('product.sizeGuide')}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {product.sizes.map((size) => {
                  const available = sizeAvailable(size.id)
                  const selected = selectedSizeId === size.id
                  return (
                    <button
                      key={size.id}
                      onClick={() => available && setSelectedSizeId(size.id)}
                      disabled={!available}
                      className={`min-w-[2.75rem] px-3 py-2 rounded-lg text-sm border transition-colors ${
                        selected ? 'border-brand-gold bg-brand-light text-brand' : 'border-gray-200 text-gray-700'
                      } ${!available ? 'opacity-30 cursor-not-allowed line-through' : ''}`}
                    >
                      {size.name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* حالة التوفر — only shown when there's something real to report:
              either a specific variant's stock count, or the selected color
              having been switched off entirely. A combo with no variant at
              all is unlimited stock, so it says nothing rather than
              overclaiming a stock number that doesn't exist. */}
          {(selectedVariant || isOutOfStock) && (!needsColor || selectedColorId) && (!needsSize || selectedSizeId) && (
            <p className={`text-xs mt-4 ${isOutOfStock ? 'text-red-500' : 'text-green-600'}`}>
              {isOutOfStock
                ? t('product.outOfStock')
                : t('product.availableCount', { count: selectedVariant.stockQuantity })}
            </p>
          )}

          {/* الكمية */}
          <div className="mt-6">
            <p className="text-sm font-medium text-gray-800 mb-2.5">{t('product.quantity')}</p>
            <div className="flex items-center border border-gray-200 rounded-lg w-fit">
              <button
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={quantity <= 1}
                className="p-2.5 text-gray-600 hover:text-brand-gold disabled:opacity-30 transition-colors"
                aria-label={t('cart.decreaseQty')}
              >
                <Minus size={14} />
              </button>
              <span className="w-10 text-center text-sm">{quantity}</span>
              <button
                onClick={() => setQuantity((q) => Math.min(maxQuantity || DEFAULT_MAX_QUANTITY, q + 1))}
                disabled={quantity >= (maxQuantity || DEFAULT_MAX_QUANTITY)}
                className="p-2.5 text-gray-600 hover:text-brand-gold disabled:opacity-30 transition-colors"
                aria-label={t('cart.increaseQty')}
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          {/* اضافة الى السلة */}
          <button
            onClick={handleAddToCart}
            disabled={!readyToAdd}
            className="w-full mt-8 bg-brand text-white rounded-xl px-6 py-3.5 text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {justAdded
              ? t('product.addedToCart')
              : isOutOfStock
              ? t('product.outOfStock')
              : t('product.addToCart')}
          </button>
        </div>
      </div>

      <ReviewsSection reviews={reviews} title={t('reviews.productTitle')} className="mt-14" />

      {showSizeGuide && sizeGuideUrl && (
        <SizeGuideModal imageUrl={sizeGuideUrl} onClose={() => setShowSizeGuide(false)} />
      )}
    </div>
  )
}