import { useCallback, useState } from 'react'
import { useCart } from '../context/cartContextDef'
import { useProductVariant } from '../hooks/useProductVariant'
import { formatMoney } from '../utils/cartUtils'
import type { StoreProduct } from '../types/commerce'
import { ProductOptions, ProductQuantityStepper } from './ProductVariantPicker'
import ProductGalleryDialog from './ProductGalleryDialog'
import { getProductGallery, responsiveImageAttributes, shopCategoryHash } from './productGallery'
import LoadingSkeleton from './LoadingSkeleton'
import { useCategoryProducts } from '../hooks/useCategoryProducts'
import ProductTile from './ProductTile'
import Button from './ui/Button'
import { Icon } from './ui/icons'
import SectionHeading from './ui/SectionHeading'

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

  const needsChoice = product.variants.length > 1 && !variantId

  return <div className="min-h-[60vh] bg-cream">
    <div className="px-4 sm:px-8">
      <nav aria-label="Breadcrumb" className="mx-auto flex min-h-11 max-w-[1440px] items-center gap-2 text-xs uppercase tracking-[0.1em] text-muted">
        <button type="button" onClick={onNavigateHome} className="min-h-9 text-muted underline underline-offset-4 hover:text-ink">Home</button>
        <span aria-hidden="true">/</span>
        <a href={collectionHref} className="inline-flex min-h-9 shrink-0 items-center whitespace-nowrap text-muted underline underline-offset-4 hover:text-ink">{categoryLabel}</a>
        <span aria-hidden="true">/</span>
        <span className="min-w-0 truncate text-ink" aria-current="page">{product.title}</span>
      </nav>
    </div>

    <main className="mx-auto grid max-w-[1440px] grid-cols-1 gap-7 px-4 pb-14 pt-3 sm:px-8 md:grid-cols-[1.2fr_1fr] md:gap-12 lg:gap-16">
      <section aria-label={`${product.title} photos`} className="flex min-w-0 flex-col gap-3 md:flex-row-reverse md:items-start">
        <div className="relative aspect-[5/6] min-w-0 flex-1 overflow-hidden rounded-xl bg-beige md:max-w-[560px]">
          {activeImage ? <button type="button" onClick={() => setGalleryOpen(true)} aria-label={`Open image zoom for ${product.title}`} className="absolute inset-0 h-full w-full cursor-zoom-in border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-ink">
            <img src={activeImage.url} srcSet={activeImageAttributes?.srcSet} sizes={activeImageAttributes?.sizes} width={activeImageAttributes?.width} height={activeImageAttributes?.height} alt={activeImage.altText || product.title} loading="eager" decoding="async" fetchPriority="high" className="h-full w-full object-cover" />
            <span className="pointer-events-none absolute bottom-3 right-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-white/95 px-4 text-xs font-medium uppercase tracking-[0.08em] text-ink">
              <MagnifyIcon />
              Zoom
            </span>
          </button> : <div className="h-full w-full" aria-label={`${product.title} image unavailable`} />}
        </div>
        {gallery.length > 1 && <nav aria-label="Choose product photo" className="flex gap-2 overflow-x-auto pb-1 md:max-h-[640px] md:flex-col md:overflow-y-auto md:overflow-x-visible md:pb-0 md:pr-1">
          {gallery.map((image, index) => <button key={image.id} type="button" onClick={() => setActiveImageIndex(index)} aria-label={`Show photo ${index + 1} of ${gallery.length}`} aria-current={index === activeImageIndex ? 'true' : undefined} className={`h-20 w-16 shrink-0 overflow-hidden rounded-md border-2 bg-beige md:h-24 md:w-[76px] ${index === activeImageIndex ? 'border-maroon' : 'border-transparent'}`}>
            <img src={image.thumbnailUrl || image.url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
          </button>)}
        </nav>}
      </section>

      <section className="min-w-0 md:pt-2">
        <p className="m-0 text-xs font-medium uppercase tracking-[0.2em] text-ink/80">{categoryLabel}</p>
        <h1 className="m-0 mt-2 font-serif text-[clamp(1.9rem,3.2vw,2.6rem)] font-medium leading-[1.1] text-ink">{product.title}</h1>
        {product.subtitle && <p className="mb-0 mt-3 text-base leading-6 text-muted">{product.subtitle}</p>}
        <p className="mb-0 mt-4 font-serif text-3xl tabular-nums text-ink">
          {hasPriceRange && <span className="mr-2 text-lg text-muted">From</span>}
          {formatMoney(price.amount, price.currencyCode)}
          {hasPriceRange && <span className="text-lg text-muted"> – {formatMoney(product.priceRange.max.amount, product.priceRange.max.currencyCode)}</span>}
        </p>
        <p className="mb-0 mt-2 text-sm text-muted" role="status">{product.availableForSale ? 'In stock' : 'Currently unavailable'}</p>
        <div className="my-6 border-t border-border" />

        {product.variants.length > 1 && <div className="mb-6"><ProductOptions product={product} value={variantId} onChange={setVariantId} /></div>}

        {cartItem
          ? <ProductQuantityStepper title={product.title} quantity={cartItem.quantity} maximumQuantity={maximumQuantity} disabled={isCartMutating} onIncrease={() => void increaseQuantity()} onDecrease={() => void decreaseQuantity()} className="w-full justify-between rounded-md" />
          : <Button variant="pill" onClick={() => void addToBag()} disabled={!canAdd} aria-label={`Add ${product.title} to bag`} className="w-full text-base">
            <Icon name="cart" className="h-5 w-5" />
            {!product.availableForSale ? 'Sold out' : addFeedback === 'error' ? 'Try again' : needsChoice ? 'Choose an option' : 'Add to Cart'}
          </Button>}
        {addFeedback === 'error' && <p className="mb-0 mt-3 text-sm text-red-800" role="alert">We couldn’t add this item. Please try again.</p>}
        {addFeedback === 'added' && <p className="mb-0 mt-3 text-sm text-muted" role="status">Added to your bag.</p>}

        {product.description && <div className="mt-7 border-t border-border pt-5">
          <h2 className="m-0 font-serif text-2xl font-medium text-ink">About this piece</h2>
          <p className="mb-0 mt-3 whitespace-pre-line text-base leading-7 text-ink/85">{product.description}</p>
        </div>}

        {(product.specs.burnTime || product.specs.material || product.specs.scentNotes) && <dl className="mb-0 mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {product.specs.scentNotes && <div className="border-b border-border pb-3"><dt className="text-xs uppercase tracking-[0.1em] text-muted">Scent notes</dt><dd className="mb-0 mt-1 text-base text-ink">{product.specs.scentNotes}</dd></div>}
          {product.specs.burnTime && <div className="border-b border-border pb-3"><dt className="text-xs uppercase tracking-[0.1em] text-muted">Burn time</dt><dd className="mb-0 mt-1 text-base text-ink">{product.specs.burnTime}</dd></div>}
          {product.specs.material && <div className="border-b border-border pb-3"><dt className="text-xs uppercase tracking-[0.1em] text-muted">Materials</dt><dd className="mb-0 mt-1 text-base text-ink">{product.specs.material}</dd></div>}
        </dl>}

        <details className="group mt-6 border-y border-border">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between font-serif text-xl text-ink [&::-webkit-details-marker]:hidden">
            Shipping &amp; Delivery
            <Icon name="plus" className="h-5 w-5 group-open:hidden" /><Icon name="minus" className="hidden h-5 w-5 group-open:block" />
          </summary>
          <p className="mb-4 mt-0 text-base leading-7 text-ink/85">Read our <a href="/policies/shipping" className="underline underline-offset-4">shipping &amp; delivery policy</a> and <a href="/policies/returns" className="underline underline-offset-4">returns &amp; refunds</a>.</p>
        </details>
      </section>
    </main>

    {product.category && <MoreFromMausam category={product.category} excludeHandle={product.handle} />}
    {galleryOpen && gallery.length > 0 && <ProductGalleryDialog images={gallery} title={product.title} initialIndex={activeImageIndex} onClose={closeGallery} />}
  </div>
}

function MoreFromMausam({ category, excludeHandle }: { category: NonNullable<StoreProduct['category']>; excludeHandle: string }) {
  const { status, products } = useCategoryProducts(category, 4, excludeHandle)
  if (status !== 'ready' || products.length === 0) return null
  return (
    <section aria-labelledby="more-heading" className="border-t border-border py-14">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-8">
        <SectionHeading id="more-heading" label="You may also like" title="More from" italic="Mausam Artwork" className="mb-8" />
        <div className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4 lg:gap-x-6">
          {products.map((item) => <ProductTile key={item.id} product={item} sizes="(max-width: 1024px) 50vw, 25vw" />)}
        </div>
      </div>
    </section>
  )
}

function MagnifyIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0">
    <circle cx="10.8" cy="10.8" r="6.3" />
    <path d="m16 16 4 4M10.8 8v5.6M8 10.8h5.6" />
  </svg>
}
