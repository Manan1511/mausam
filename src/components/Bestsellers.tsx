import { useEffect, useRef, useState } from 'react'
import { useCart } from '../context/cartContextDef'
import type { StoreProduct } from '../types/commerce'
import { formatMoney } from '../utils/cartUtils'
import { ProductQuantityStepper, ProductVariantSelect } from './ProductVariantPicker'
import { useProductVariant } from '../hooks/useProductVariant'
import { productPagePath, responsiveImageAttributes } from './productGallery'
import { BotanicalDivider } from './BotanicalGraphics'
import LoadingSkeleton from './LoadingSkeleton'
import { advanceCarouselOffset, FEATURED_CAROUSEL_SPEED } from './productCarousel'
import { ProductCardDetails } from './ProductCardDetails'

export default function Bestsellers() {
  const { featuredProducts, status, mode, homepageStatus } = useCart()
  const railRef = useRef<HTMLDivElement>(null)
  const inViewRef = useRef(false)
  const hoveredRef = useRef(false)
  const [autoPlayEnabled, setAutoPlayEnabled] = useState(false)

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    setAutoPlayEnabled(!preference.matches)

    function handlePreferenceChange(event: MediaQueryListEvent) {
      setAutoPlayEnabled(!event.matches)
    }

    preference.addEventListener('change', handlePreferenceChange)
    return () => preference.removeEventListener('change', handlePreferenceChange)
  }, [])

  useEffect(() => {
    const rail = railRef.current
    if (!rail || featuredProducts.length < 2) return

    const observer = new IntersectionObserver(([entry]) => {
      inViewRef.current = entry.isIntersecting
    }, { threshold: 0.1 })
    observer.observe(rail)
    return () => observer.disconnect()
  }, [featuredProducts.length])

  useEffect(() => {
    const rail = railRef.current
    if (!autoPlayEnabled || !rail || featuredProducts.length < 2) return

    let animationFrame = 0
    let previousFrame = 0

    function animate(now: number) {
      const currentRail = railRef.current
      if (!currentRail) return

      const elapsed = previousFrame ? Math.min(now - previousFrame, 50) : 0
      previousFrame = now
      const isPaused = document.hidden
        || !inViewRef.current
        || hoveredRef.current

      const firstCard = currentRail.querySelector<HTMLElement>('[data-featured-card]:not([data-featured-loop-copy])')
      const loopStart = currentRail.querySelector<HTMLElement>('[data-featured-loop-copy]')
      const cycleWidth = firstCard && loopStart ? loopStart.offsetLeft - firstCard.offsetLeft : 0
      if (cycleWidth > currentRail.clientWidth) {
        currentRail.scrollLeft = advanceCarouselOffset(
          currentRail.scrollLeft,
          elapsed,
          cycleWidth,
          FEATURED_CAROUSEL_SPEED,
          isPaused,
        )
      }

      animationFrame = window.requestAnimationFrame(animate)
    }

    animationFrame = window.requestAnimationFrame(animate)
    return () => window.cancelAnimationFrame(animationFrame)
  }, [autoPlayEnabled, featuredProducts.length])

  return (
    <section id="bestsellers" role="region" aria-roledescription="carousel" aria-labelledby="bestsellers-heading" className="scroll-mt-28 bg-cream py-14 sm:py-18 lg:py-24">
      <div className="mx-auto max-w-[1440px]">
        <div className="mb-6 flex justify-center px-4 sm:mb-8">
          <BotanicalDivider className="h-7 w-48 text-gold" />
        </div>
        <div className="mb-7 flex flex-col gap-4 px-4 sm:mb-9 sm:flex-row sm:items-end sm:justify-between sm:gap-4 sm:px-6 lg:px-10">
          <div>
            <h2 id="bestsellers-heading" className="m-0 font-serif text-3xl font-normal leading-[1.05] text-ink sm:text-4xl lg:text-5xl">Featured creations</h2>
            <p className="mb-0 mt-3 max-w-[55ch] text-sm leading-6 text-muted">A closer look at pieces from the Mausam collection.</p>
          </div>
        </div>

        <div
          id="featured-product-list"
          ref={railRef}
          role="list"
          aria-label="Featured products"
          onPointerEnter={(event) => { if (event.pointerType !== 'touch') hoveredRef.current = true }}
          onPointerLeave={(event) => { if (event.pointerType !== 'touch') hoveredRef.current = false }}
          className={`featured-product-rail grid items-start ${autoPlayEnabled ? 'snap-none' : 'snap-x snap-mandatory'} auto-cols-[minmax(72%,1fr)] grid-flow-col gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 sm:auto-cols-[minmax(38%,1fr)] sm:gap-5 sm:px-6 lg:auto-cols-[calc((100%-4.5rem)/4)] lg:gap-6 lg:px-10`}
        >
          {featuredProducts.map((product) => <BestsellerCard key={product.id} product={product} />)}
          {featuredProducts.length > 1 && featuredProducts.map((product) => <BestsellerCard key={`loop-${product.id}`} product={product} loopCopy />)}
        </div>
        {status === 'loading' && featuredProducts.length === 0 && <LoadingSkeleton kind="cards" label="Loading featured creations" />}
        {status === 'unavailable' && <p className="px-4 py-8 text-sm text-muted sm:px-6 lg:px-10" role="alert">Featured creations are temporarily unavailable.</p>}
        {status === 'ready' && mode === 'live' && homepageStatus === 'unavailable' && <p className="px-4 py-8 text-sm text-muted sm:px-6 lg:px-10" role="alert">Featured creations could not be loaded from the storefront service.</p>}
        {status === 'ready' && featuredProducts.length === 0 && homepageStatus === 'ready' && <p className="px-4 py-8 text-sm text-muted sm:px-6 lg:px-10">Featured creations will appear here soon.</p>}
      </div>
    </section>
  )
}

function BestsellerCard({ product, loopCopy = false }: { product: StoreProduct; loopCopy?: boolean }) {
  const { variantId, setVariantId, canAdd, addFeedback, addToBag, cartItem, maximumQuantity, isCartMutating, increaseQuantity, decreaseQuantity } = useProductVariant(product)
  const categoryLabel = product.category === 'candles' ? 'Candles'
    : product.category === 'bouquets' ? 'Bouquets'
      : product.category === 'diffusers' ? 'Diffusers'
        : product.category === 'home-decor' ? 'Home décor' : product.vendor
  const image = product.images[0]

  return (
    <article role={loopCopy ? undefined : 'listitem'} aria-hidden={loopCopy || undefined} data-featured-card data-featured-loop-copy={loopCopy ? 'true' : undefined} className="group flex min-w-0 snap-start flex-col overflow-hidden rounded-sm border border-border bg-white">
      <div className="relative aspect-[4/5] overflow-hidden bg-[#f2efea]">
        {(image?.url || product.image?.url) && <a href={productPagePath(product.handle)} tabIndex={loopCopy ? -1 : undefined} aria-label={`View ${product.title}`} className="absolute inset-0 block focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-ink">
          <img
            {...(image ? responsiveImageAttributes(image, '(max-width: 640px) 75vw, 25vw') : { src: product.image?.url ?? '' })}
            alt={image?.altText || product.image?.altText || product.title}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.025]"
          />
          <span className="pointer-events-none absolute bottom-3 right-3 bg-white/95 px-2.5 py-1.5 text-[10px] uppercase tracking-[0.08em] text-ink">View product</span>
        </a>}
        {product.badge && <span className="pointer-events-none absolute left-3 top-3 bg-white/95 px-3 py-1 text-[11px] uppercase tracking-[0.08em] text-ink">{product.badge}</span>}
      </div>
      <div className="flex flex-1 flex-col px-3 pb-4 pt-4 sm:px-4 sm:pb-5">
        <p className="mb-1 text-[11px] uppercase tracking-[0.12em] text-muted">{categoryLabel}</p>
        <h3 className="m-0 font-serif text-lg font-medium leading-snug text-ink sm:text-xl"><a href={productPagePath(product.handle)} tabIndex={loopCopy ? -1 : undefined} className="decoration-transparent underline-offset-4 transition-colors hover:text-muted hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">{product.title}</a></h3>
        <ProductCardDetails product={product} />
        <ProductVariantSelect product={product} value={variantId} onChange={setVariantId} className="mb-3 mt-auto" tabIndex={loopCopy ? -1 : undefined} />
        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <span className="text-sm font-medium tabular-nums text-ink">
            {product.priceRange.min.amount !== product.priceRange.max.amount && <span className="mr-1 text-xs font-normal text-muted">From</span>}
            {formatMoney(product.priceRange.min.amount, product.priceRange.min.currencyCode)}
          </span>
          {cartItem ? <ProductQuantityStepper title={product.title} quantity={cartItem.quantity} maximumQuantity={maximumQuantity} disabled={isCartMutating} onIncrease={() => void increaseQuantity()} onDecrease={() => void decreaseQuantity()} tabIndex={loopCopy ? -1 : undefined} /> : <button type="button" onClick={() => void addToBag()} disabled={!canAdd} tabIndex={loopCopy ? -1 : undefined} aria-label={`Add ${product.title} to bag`} className="inline-flex min-h-11 items-center px-2 text-xs font-medium uppercase tracking-[0.08em] text-ink underline underline-offset-4 hover:text-muted disabled:cursor-not-allowed disabled:opacity-50">
            {!product.availableForSale ? 'Sold out' : addFeedback === 'error' ? 'Try again' : 'Add to bag'}
          </button>}
        </div>
      </div>
    </article>
  )
}
