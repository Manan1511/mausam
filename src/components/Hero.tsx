import { useStorefrontContent } from '../context/StorefrontContentProvider'
import { BotanicalBloomMark } from './BotanicalGraphics'

export default function Hero() {
  const { content, mode } = useStorefrontContent()
  if (mode === 'live' && !content) return null

  const hero = content?.hero
  const eyebrow = hero?.eyebrow ?? 'Handcrafted Scent & Floral Atelier'
  const title = hero?.title ?? 'Artisanal Candles & Bespoke Bouquets.'
  const body = hero?.body ?? 'Hand-poured botanical soy candles and everlasting preserved floral keepsakes. Individually handcrafted in our atelier to bring fragrance, warmth, and timeless beauty into every space.'
  const primaryLabel = hero?.primaryCtaLabel ?? 'Explore Collections'
  const primaryHref = hero?.primaryCtaHref ?? '#offerings'
  const secondaryLabel = hero?.secondaryCtaLabel ?? 'Bespoke Gifting →'
  const secondaryHref = hero?.secondaryCtaHref ?? '#gifting'
  const mainImage = hero?.image?.url ?? '/images/products/hero-atelier-products.webp'
  const mobileImage = hero?.mobileImage?.url ?? mainImage
  const mainAlt = hero?.image?.altText ?? 'Mausam candles and preserved rose keepsakes arranged in a warm atelier'

  return (
    <section id="collections" aria-label="Mausam Artwork collection" className="scroll-mt-28 overflow-hidden bg-beige">
      <div className="mx-auto grid max-w-[1440px] md:min-h-[560px] md:grid-cols-2">
        <div className="flex flex-col items-start justify-center px-6 py-10 sm:px-10 sm:py-14 md:order-1 lg:px-16 lg:py-20">
          <BotanicalBloomMark className="mb-4 h-8 w-8 text-gold" />
          {eyebrow && <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">{eyebrow}</p>}
          <h1 className="m-0 max-w-[12ch] font-serif text-[clamp(2.4rem,5vw,4.5rem)] font-normal leading-[0.98] text-ink">
            {title}
          </h1>
          {body && <p className="mb-0 mt-5 max-w-[52ch] text-sm leading-6 text-[#544c44] sm:text-base sm:leading-7">{body}</p>}
          <div className="mt-7 flex flex-wrap items-center gap-3 sm:mt-8 sm:gap-5">
            {primaryLabel && primaryHref && <a href={primaryHref} className="inline-flex min-h-12 items-center justify-center bg-ink px-7 text-[11px] font-medium uppercase tracking-[0.12em] text-white transition-colors hover:bg-[#484139] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">{primaryLabel}</a>}
            {secondaryLabel && secondaryHref && <a href={secondaryHref} className="inline-flex min-h-12 items-center justify-center border border-ink px-6 text-[11px] font-medium uppercase tracking-[0.1em] text-ink transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">{secondaryLabel}</a>}
          </div>
        </div>

        <picture className="relative order-first block aspect-square w-full sm:aspect-[4/3] md:order-2 md:aspect-auto">
          {mobileImage && <source srcSet={mobileImage} media="(max-width: 767px)" />}
          <img src={mainImage} alt={mainAlt} fetchPriority="high" decoding="async" className="absolute inset-0 h-full w-full object-cover object-center" />
        </picture>
      </div>
      <span className="sr-only">Shop handcrafted candles, floral keepsakes and home fragrance.</span>
    </section>
  )
}
