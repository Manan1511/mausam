import { giftSteps } from '../data'
import { useStorefrontContent } from '../context/StorefrontContentProvider'

const DEFAULT_GIFT_IMAGE = '/images/products/bouquet-celebration-tag.webp'

export default function GiftingAtelier() {
  const { content, mode } = useStorefrontContent()
  if (mode === 'live' && !content) return null

  const gifting = content?.gifting
  const steps = mode === 'preview' ? giftSteps : gifting?.steps ?? []
  const image = gifting?.image?.url ?? DEFAULT_GIFT_IMAGE
  const imageAlt = gifting?.image?.altText ?? 'A floral keepsake prepared as a gift'
  const eyebrow = gifting?.eyebrow ?? 'The Gifting Atelier'
  const title = gifting?.title ?? 'Thoughtful Keepsakes & Bespoke Gifting'
  const body = gifting?.body ?? 'From birthday surprises and anniversary boxes to wedding favors and festive corporate hampers, each piece is packaged to delight.'
  const primaryLabel = gifting?.ctaLabel ?? 'Explore Gifting Curations'
  const configuredPrimaryHref = gifting?.ctaHref ?? '/gifting'
  const primaryHref = configuredPrimaryHref === '#offerings' ? '/gifting' : configuredPrimaryHref
  const secondaryLabel = mode === 'preview' ? 'Bespoke gifting' : gifting?.secondaryCtaLabel
  const configuredSecondaryHref = mode === 'preview' ? undefined : gifting?.secondaryCtaHref
  const secondaryHref = configuredSecondaryHref?.includes('919876543210') ? undefined : configuredSecondaryHref

  return (
    <section id="gifting" className="scroll-mt-28 bg-white py-14 sm:py-18 lg:py-24">
      <div className="mx-auto grid max-w-[1440px] lg:grid-cols-2">
        <div className="relative min-h-[320px] overflow-hidden bg-[#f0ece6] sm:min-h-[440px] lg:min-h-[640px]">
          <img src={image} alt={imageAlt} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
        </div>
        <div className="flex flex-col justify-center px-5 py-10 sm:px-10 sm:py-14 lg:px-14 xl:px-20">
          {eyebrow && <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.15em] text-muted">{eyebrow}</p>}
          <h2 className="m-0 max-w-[14ch] font-serif text-3xl font-semibold leading-[1.04] text-ink sm:text-4xl lg:text-5xl">{title}</h2>
          {body && <p className="text-pretty mb-0 mt-4 max-w-[56ch] text-sm leading-6 text-[#5d554d] sm:text-base sm:leading-7">{body}</p>}
          {steps.length > 0 && (
            <ol className="mt-8 list-none border-t border-border p-0">
              {steps.map((step, index) => (
                <li key={`${step.title}-${index}`} className="grid grid-cols-[2.5rem_1fr] gap-3 border-b border-border py-4 sm:grid-cols-[3rem_1fr]">
                  <span className="font-serif text-xl text-muted">{String(index + 1).padStart(2, '0')}</span>
                  <span>
                    <span className="block font-medium text-ink">{step.title}</span>
                    <span className="mt-1 block text-xs leading-5 text-muted sm:text-[13px] sm:leading-6">{step.description}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
          <div className="mt-7 flex flex-wrap gap-x-6 gap-y-3">
            {primaryLabel && primaryHref && <a href={primaryHref} className="inline-flex min-h-12 items-center bg-ink px-6 text-[11px] font-medium uppercase tracking-[0.1em] text-white hover:bg-[#484139]">{primaryLabel}</a>}
            {secondaryLabel && secondaryHref && <a href={secondaryHref} target={secondaryHref.startsWith('https://') ? '_blank' : undefined} rel={secondaryHref.startsWith('https://') ? 'noopener noreferrer' : undefined} className="inline-flex min-h-12 items-center border-b border-ink text-[11px] font-medium uppercase tracking-[0.1em] text-ink hover:text-muted">{secondaryLabel}</a>}
          </div>
        </div>
      </div>
    </section>
  )
}
