import { useStorefrontContent } from '../context/StorefrontContentProvider'
import Button from './ui/Button'

const DEFAULT_IMAGE = '/images/hero-banner.webp'
const DEFAULT_MOBILE_IMAGE = '/images/hero-banner-mobile.webp'
const DEFAULT_TITLE = 'Where every\nMausam Blooms'

/**
 * Full-bleed photo with centred text. A title with a line break shows its first line in italics
 * and the rest in large capitals; a single-line title is shown in capitals.
 */
export default function Hero() {
  const { content, mode } = useStorefrontContent()
  if (mode === 'live' && !content) return null

  const hero = content?.hero
  const title = hero?.title?.trim() || DEFAULT_TITLE
  const [firstLine, ...rest] = title.split('\n')
  const italicLine = rest.length > 0 ? firstLine : ''
  const mainLine = rest.length > 0 ? rest.join(' ') : firstLine
  const label = hero?.primaryCtaLabel ?? 'Discover'
  const href = hero?.primaryCtaHref ?? '#offerings'
  const eyebrow = hero?.eyebrow || 'Mausam Artwork'
  const mainImage = hero?.image?.url ?? DEFAULT_IMAGE
  const mobileImage = hero?.mobileImage?.url ?? (hero?.image?.url ? mainImage : DEFAULT_MOBILE_IMAGE)
  const alt = hero?.image?.altText ?? ''

  return (
    <section id="collections" aria-label="Mausam Artwork collection" className="relative isolate flex min-h-[520px] scroll-mt-28 items-center justify-center overflow-hidden bg-cocoa md:min-h-[clamp(480px,48vw,740px)]">
      <picture>
        <source srcSet={mobileImage} media="(max-width: 767px)" />
        <img src={mainImage} alt={alt} fetchPriority="high" decoding="async" className="animate-hero-zoom absolute inset-0 -z-10 h-full w-full object-cover" />
      </picture>
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-cocoa/10 bg-[radial-gradient(ellipse_60%_65%_at_50%_50%,rgba(58,31,23,0.62),transparent)]" />

      <div className="px-6 py-14 text-center text-white">
        <p className="animate-rise m-0 flex items-center justify-center gap-4 text-xs font-medium uppercase tracking-[0.4em] text-white/95 sm:text-sm">
          <span aria-hidden="true" className="hidden h-px w-14 bg-white/70 sm:block" />{eyebrow}<span aria-hidden="true" className="hidden h-px w-14 bg-white/70 sm:block" />
        </p>
        <h1 style={{ '--rise-delay': '120ms' } as React.CSSProperties} className="animate-rise m-0 mt-5 font-serif font-medium text-white [text-shadow:0_2px_24px_rgba(40,18,10,0.45)]">
          {italicLine && <span className="block text-[clamp(2.4rem,6vw,4.75rem)] font-normal italic leading-none">{italicLine}</span>}
          <span className="mx-auto mt-1 flex max-w-[16ch] items-center justify-center gap-3 text-[clamp(2.6rem,7.4vw,6.25rem)] font-normal uppercase leading-[0.98] tracking-[0.02em] sm:max-w-none sm:gap-5">
            <span aria-hidden="true" className="hidden text-[0.3em] text-white/80 sm:inline">✦</span>{mainLine}<span aria-hidden="true" className="hidden text-[0.3em] text-white/80 sm:inline">✦</span>
          </span>
        </h1>
        <span aria-hidden="true" className="animate-rise mx-auto mt-5 hidden h-px w-[min(34rem,60%)] bg-white/60 [--rise-delay:200ms] sm:block" />
        {label && href && <Button href={href} variant="light" className="animate-rise mt-9 [--rise-delay:260ms]">{label}</Button>}
      </div>
    </section>
  )
}
