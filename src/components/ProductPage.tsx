import { useCallback, useState } from 'react'
import { useCart } from '../context/cartContextDef'
import { useProductVariant } from '../hooks/useProductVariant'
import { formatMoney } from '../utils/cartUtils'
import type { StoreProduct } from '../types/commerce'
import { ProductQuantityStepper, ProductVariantSelect } from './ProductVariantPicker'
import ProductGalleryDialog from './ProductGalleryDialog'
import { getProductGallery, responsiveImageAttributes, shopCategoryHash } from './productGallery'
import LoadingSkeleton from './LoadingSkeleton'
import { BotanicalBloomMark } from './BotanicalGraphics'

export default function ProductPage({ handle, onNavigateHome }: { handle: string; onNavigateHome: () => void }) {
  const { products, status } = useCart()

  if (status === 'loading') {
    return <main><LoadingSkeleton kind="product" label="Loading product" /></main>
  }

  if (status === 'unavailable') {
    return <ProductMessage title="Product details are unavailable" onNavigateHome={onNavigateHome} />
  }

  const product = products.find((item) => item.handle === handle)
  if (!product) return <ProductMessage title="This creation could not be found" onNavigateHome={onNavigateHome} />

  return <ProductDetails product={product} onNavigateHome={onNavigateHome} />
}

function ProductMessage({ title, onNavigateHome }: { title: string; onNavigateHome: () => void }) {
  return <main className="mx-auto flex min-h-[55vh] max-w-7xl flex-col items-start justify-center px-4 py-16 sm:px-6 lg:px-10">
    <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-muted">Mausam Artwork</p>
    <h1 className="m-0 font-serif text-3xl font-semibold text-ink">{title}</h1>
    <button type="button" onClick={onNavigateHome} className="mt-6 min-h-11 border border-ink px-5 text-xs uppercase tracking-[0.1em] text-ink hover:bg-ink hover:text-white">Return to the atelier</button>
  </main>
}

function ProductDetails({ product, onNavigateHome }: { product: StoreProduct; onNavigateHome: () => void }) {
  const [activeImageIndex, setActiveImageIndex] = useState(0)
  const [galleryOpen, setGalleryOpen] = useState(false)
  const closeGallery = useCallback(() => setGalleryOpen(false), [])
  const gallery = getProductGallery(product.images, product.image).filter((image) => image.url.trim().length > 0)
  const activeImage = gallery[activeImageIndex] ?? gallery[0]
  const activeImageAttributes = activeImage ? responsiveImageAttributes(activeImage, '(max-width: 767px) 100vw, 50vw') : null
  const { variantId, setVariantId, variant, canAdd, addFeedback, addToBag, cartItem, maximumQuantity, isCartMutating, increaseQuantity, decreaseQuantity } = useProductVariant(product)
  const categoryLabel = product.category === 'candles' ? 'Artisanal Candle'
    : product.category === 'bouquets' ? 'Floral Keepsake'
      : product.category === 'diffusers' ? 'Fragrance Diffuser'
        : product.category === 'home-decor' ? 'Home Décor' : 'Atelier Creation'
  const collectionHref = `/${shopCategoryHash(product.category ?? 'all')}`
  const price = variant?.price ?? product.priceRange.min
  const hasPriceRange = !variant && product.priceRange.min.amount !== product.priceRange.max.amount

  return <div className="min-h-[60vh] bg-white">
    <div className="border-b border-border px-4 py-2 sm:px-6 lg:px-10">
      <div className="mx-auto flex max-w-[1440px] items-center gap-2 text-[11px] uppercase tracking-[0.08em] text-muted">
        <button type="button" onClick={onNavigateHome} className="min-h-9 text-muted underline underline-offset-4 hover:text-ink">Home</button>
        <span aria-hidden="true">/</span>
        <a href={collectionHref} className="min-h-9 inline-flex items-center text-muted underline underline-offset-4 hover:text-ink">{categoryLabel}</a>
        <span aria-hidden="true">/</span>
        <span className="min-w-0 truncate text-ink" aria-current="page">{product.title}</span>
      </div>
    </div>

    <main className="mx-auto grid max-w-[1440px] grid-cols-1 gap-7 px-4 py-6 sm:px-6 sm:py-10 md:grid-cols-2 md:gap-10 lg:px-10 lg:py-14 lg:gap-16">
      <section aria-label={`${product.title} photos`} className="min-w-0">
        <div className="relative aspect-[4/5] overflow-hidden rounded-lg bg-[#f2efea]">
          {activeImage ? <button type="button" onClick={() => setGalleryOpen(true)} aria-label={`Open image zoom for ${product.title}`} className="absolute inset-0 h-full w-full cursor-zoom-in border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-ink">
            <img src={activeImage.url} srcSet={activeImageAttributes?.srcSet} sizes={activeImageAttributes?.sizes} width={activeImageAttributes?.width} height={activeImageAttributes?.height} alt={activeImage.altText || product.title} loading="eager" decoding="async" fetchPriority="high" className="h-full w-full object-cover" />
            <span className="pointer-events-none absolute bottom-3 right-3 inline-flex min-h-11 items-center gap-2 rounded-sm bg-white/95 px-3 text-xs font-medium uppercase tracking-[0.08em] text-ink">
              <MagnifyIcon />
              Zoom image
            </span>
          </button> : <div className="h-full w-full" aria-label={`${product.title} image unavailable`} />}
        </div>
        {gallery.length > 1 && <nav aria-label="Choose product photo" className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {gallery.map((image, index) => <button key={image.id} type="button" onClick={() => setActiveImageIndex(index)} aria-label={`Show photo ${index + 1} of ${gallery.length}`} aria-current={index === activeImageIndex ? 'true' : undefined} className={`h-16 w-16 shrink-0 overflow-hidden rounded-md border-2 bg-white sm:h-20 sm:w-20 ${index === activeImageIndex ? 'border-ink' : 'border-transparent'}`}>
            <img src={image.thumbnailUrl || image.url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
          </button>)}
        </nav>}
      </section>

      <section className="min-w-0 md:pt-2 lg:pt-5">
        <div className="mb-3 flex items-center gap-2">
          <BotanicalBloomMark className="h-5 w-5 shrink-0 text-gold" />
          <p className="m-0 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">{categoryLabel}</p>
        </div>
        <h1 className="m-0 font-serif text-3xl font-semibold leading-tight text-ink sm:text-4xl lg:text-5xl">{product.title}</h1>
        {product.subtitle && <p className="mb-0 mt-3 text-sm leading-6 text-muted sm:text-base">{product.subtitle}</p>}
        <p className="mb-0 mt-5 text-lg font-medium tabular-nums text-ink">
          {hasPriceRange && <span className="mr-1 text-sm font-normal text-muted">From</span>}
          {formatMoney(price.amount, price.currencyCode)}
          {hasPriceRange && <span className="text-sm font-normal text-muted"> – {formatMoney(product.priceRange.max.amount, product.priceRange.max.currencyCode)}</span>}
        </p>
        <p className="mb-0 mt-3 text-sm text-muted" role="status">{product.availableForSale ? 'In stock' : 'Currently unavailable'}</p>
        <div className="my-6 border-t border-border" />
        {product.variants.length > 1 && <div className="mb-5">
          <p className="mb-2 text-xs font-medium uppercase tracking-[0.1em] text-ink">Choose an option</p>
          <ProductVariantSelect product={product} value={variantId} onChange={setVariantId} />
        </div>}
        {cartItem ? <ProductQuantityStepper title={product.title} quantity={cartItem.quantity} maximumQuantity={maximumQuantity} disabled={isCartMutating} onIncrease={() => void increaseQuantity()} onDecrease={() => void decreaseQuantity()} className="w-full justify-between" /> : <button type="button" onClick={() => void addToBag()} disabled={!canAdd} aria-label={`Add ${product.title} to bag`} className="inline-flex min-h-12 w-full items-center justify-center bg-ink px-5 text-xs font-medium uppercase tracking-[0.12em] text-white transition-colors hover:bg-[#484139] disabled:cursor-not-allowed disabled:bg-[#77716b]">
          {!product.availableForSale ? 'Sold out' : addFeedback === 'error' ? 'Try again' : product.variants.length > 1 && !variantId ? 'Choose an option' : 'Add to bag'}
        </button>}
        {addFeedback === 'error' && <p className="mb-0 mt-3 text-sm text-[#a32626]" role="alert">We couldn’t add this item. Please try again.</p>}
        {addFeedback === 'added' && <p className="mb-0 mt-3 text-sm text-muted" role="status">Added to your bag.</p>}

        <div className="mt-7 border-y border-border py-5">
          <h2 className="m-0 font-serif text-xl font-semibold text-ink">About this piece</h2>
          <p className="mb-0 mt-3 whitespace-pre-line text-sm leading-6 text-muted">{product.description}</p>
        </div>

        {(product.specs.burnTime || product.specs.material || product.specs.scentNotes) && <dl className="mb-0 mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {product.specs.scentNotes && <div className="border-b border-border pb-3"><dt className="text-[10px] uppercase tracking-[0.1em] text-muted">Scent notes</dt><dd className="mb-0 mt-1 text-sm text-ink">{product.specs.scentNotes}</dd></div>}
          {product.specs.burnTime && <div className="border-b border-border pb-3"><dt className="text-[10px] uppercase tracking-[0.1em] text-muted">Burn time</dt><dd className="mb-0 mt-1 text-sm text-ink">{product.specs.burnTime}</dd></div>}
          {product.specs.material && <div className="border-b border-border pb-3"><dt className="text-[10px] uppercase tracking-[0.1em] text-muted">Materials</dt><dd className="mb-0 mt-1 text-sm text-ink">{product.specs.material}</dd></div>}
        </dl>}
      </section>
    </main>

    {galleryOpen && gallery.length > 0 && <ProductGalleryDialog images={gallery} title={product.title} initialIndex={activeImageIndex} onClose={closeGallery} />}
  </div>
}

function MagnifyIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0">
    <circle cx="10.8" cy="10.8" r="6.3" />
    <path d="m16 16 4 4M10.8 8v5.6M8 10.8h5.6" />
  </svg>
}
