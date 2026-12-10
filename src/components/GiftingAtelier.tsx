import { giftSteps } from '../data'
import { useStorefrontContent } from '../context/StorefrontContentProvider'
import Button from './ui/Button'
import { Icon, type IconName } from './ui/icons'
import SectionHeading from './ui/SectionHeading'

const STEP_ICONS: IconName[] = ['calendar', 'candle', 'pencil', 'gift', 'truck']

export default function GiftingAtelier() {
  const { content, mode } = useStorefrontContent()
  if (mode === 'live' && !content) return null

  const gifting = content?.gifting
  const steps = mode === 'preview' ? giftSteps : gifting?.steps ?? []
  const eyebrow = gifting?.eyebrow ?? 'The Gifting Atelier'
  const title = gifting?.title ?? 'Personalisation, in Every Detail'
  const body = gifting?.body ?? 'From intimate celebrations to grand occasions, Mausam Artwork allows each gift to become distinctly yours. Depending on the occasion and scale, gifts can be personalised through curated candle selections, bespoke packaging, personalised notes, custom labels, event details, colour & packaging adaptations, curated gift sets, and bulk gifting.'
  const primaryLabel = gifting?.ctaLabel ?? 'Discover The Gifting Atelier'
  const configuredPrimaryHref = gifting?.ctaHref ?? '/gifting'
  const primaryHref = configuredPrimaryHref === '#offerings' ? '/gifting' : configuredPrimaryHref
  const secondaryLabel = mode === 'preview' ? 'Bespoke gifting' : gifting?.secondaryCtaLabel
  const configuredSecondaryHref = mode === 'preview' ? undefined : gifting?.secondaryCtaHref
  const secondaryHref = configuredSecondaryHref?.includes('919876543210') ? undefined : configuredSecondaryHref

  const words = title.trim().split(/\s+/)
  const lead = words.length > 3 ? words.slice(0, -2).join(' ') : title
  const tail = words.length > 3 ? words.slice(-2).join(' ') : undefined

  return (
    <section id="gifting" aria-labelledby="gifting-heading" className="scroll-mt-28 bg-cream py-14 sm:py-20">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-8">
        <SectionHeading id="gifting-heading" label={eyebrow} title={lead} italic={tail} />
        {body && <p className="mx-auto mb-0 mt-5 max-w-[64ch] text-center text-[15px] leading-6 text-ink/85">{body}</p>}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
          {primaryLabel && primaryHref && <Button href={primaryHref} variant="pill">{primaryLabel} <Icon name="arrowUpRight" className="h-4 w-4" /></Button>}
          {secondaryLabel && secondaryHref && <Button href={secondaryHref} variant="link" {...(secondaryHref.startsWith('https://') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{secondaryLabel}</Button>}
        </div>

        {steps.length > 0 && (
          <ol className="m-0 mt-12 grid list-none gap-x-4 gap-y-8 p-0 sm:grid-cols-2 lg:flex lg:items-start lg:gap-0">
            {steps.map((step, index) => (
              <li key={`${step.title}-${index}`} className="flex flex-1 items-start lg:contents">
                <div className="flex-1 text-center lg:px-3">
                  <span className="mx-auto flex h-28 w-24 flex-col items-center justify-end gap-3 rounded-t-full bg-beige pb-4 text-ink" aria-hidden="true">
                    <span className="text-sm tracking-[0.15em] text-ink/80">{String(index + 1).padStart(2, '0')}</span>
                    <Icon name={STEP_ICONS[index % STEP_ICONS.length]} className="h-7 w-7" />
                  </span>
                  <p className="m-0 mt-4 font-serif text-2xl font-medium leading-tight text-ink">{step.title}</p>
                  <p className="mx-auto mb-0 mt-2 max-w-[26ch] text-sm leading-6 text-muted">{step.description}</p>
                </div>
                {index < steps.length - 1 && <span aria-hidden="true" className="mt-14 hidden h-px w-10 shrink-0 bg-ink/30 lg:block" />}
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}
