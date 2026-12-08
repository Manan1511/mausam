import { useEffect, useRef, useState } from 'react'
import { useCart } from '../context/cartContextDef'
import type { StoreProduct } from '../types/commerce'
import ProductTile from './ProductTile'
import LoadingSkeleton from './LoadingSkeleton'
import { advanceCarouselOffset, FEATURED_CAROUSEL_SPEED } from './productCarousel'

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
    <section id="bestsellers" role="region" aria-roledescription="carousel" aria-labelledby="bestsellers-heading" className="scroll-mt-28 bg-cream py-8 sm:py-10 lg:py-12">
      <div className="mx-auto max-w-[1440px]">
        <h2 id="bestsellers-heading" className="m-0 mb-5 px-4 font-serif text-3xl font-semibold leading-[1.05] text-ink sm:mb-6 sm:px-6 sm:text-4xl lg:px-10 lg:text-5xl">Featured creations</h2>

        <div
          id="featured-product-list"
          ref={railRef}
          role="list"
          aria-label="Featured products"
          onPointerEnter={(event) => { if (event.pointerType !== 'touch') hoveredRef.current = true }}
          onPointerLeave={(event) => { if (event.pointerType !== 'touch') hoveredRef.current = false }}
          className={`featured-product-rail grid ${autoPlayEnabled ? 'snap-none' : 'snap-x snap-mandatory'} auto-cols-[minmax(72%,1fr)] grid-flow-col gap-2 overflow-x-auto overscroll-x-contain px-4 sm:auto-cols-[minmax(38%,1fr)] sm:px-6 lg:auto-cols-[calc((100%-1rem)/3)] lg:px-10`}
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
  return (
    <div role={loopCopy ? undefined : 'listitem'} aria-hidden={loopCopy || undefined} data-featured-card data-featured-loop-copy={loopCopy ? 'true' : undefined} className="min-w-0 snap-start">
      <ProductTile product={product} sizes="(max-width: 640px) 75vw, 33vw" tabIndex={loopCopy ? -1 : undefined} />
    </div>
  )
}
