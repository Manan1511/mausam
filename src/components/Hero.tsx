import { useStorefrontContent } from '../context/StorefrontContentProvider'

const DEFAULT_IMAGE = '/images/hero-banner.webp'
const DEFAULT_MOBILE_IMAGE = '/images/hero-banner-mobile.webp'

/** Full-width photo banner: the whole image at its own proportions, one small button on it. */
export default function Hero() {
  const { content, mode } = useStorefrontContent()
  if (mode === 'live' && !content) return null

  const hero = content?.hero
  const title = hero?.title ?? 'Artisanal Candles & Bespoke Bouquets.'
  const label = hero?.primaryCtaLabel ?? 'Explore'
  const href = hero?.primaryCtaHref ?? '#offerings'
  const mainImage = hero?.image?.url ?? DEFAULT_IMAGE
  // A custom desktop image keeps working on phones until a custom mobile one is uploaded.
  const mobileImage = hero?.mobileImage?.url ?? (hero?.image?.url ? mainImage : DEFAULT_MOBILE_IMAGE)
  const alt = hero?.image?.altText ?? 'Mausam Artwork candles and preserved flower bouquets'

  return (
    <section id="collections" aria-label="Mausam Artwork collection" className="relative scroll-mt-28 bg-cream">
      <h1 className="sr-only">{title}</h1>
      <a href={href} aria-label={label} tabIndex={-1} className="block">
        <picture>
          <source srcSet={mobileImage} media="(max-width: 767px)" />
          <img src={mainImage} alt={alt} fetchPriority="high" decoding="async" className="block h-auto max-h-[calc(100svh-7rem)] w-full object-contain" />
        </picture>
      </a>
      {label && href && (
        <a
          href={href}
          className="absolute bottom-5 left-1/2 inline-flex min-h-11 -translate-x-1/2 items-center justify-center bg-white/95 px-8 text-[11px] font-medium uppercase tracking-[0.16em] text-ink shadow-[0_8px_24px_-10px_rgba(0,0,0,0.5)] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:bottom-8"
        >
          {label}
        </a>
      )}
    </section>
  )
}
