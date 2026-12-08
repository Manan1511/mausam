import { offerBanners } from '../content/homeProof'

export default function OffersBanner() {
  if (offerBanners.length === 0) return null

  return (
    <section aria-label="Current offers" className="bg-gold text-white">
      <ul className="m-0 mx-auto flex max-w-[1440px] list-none flex-wrap items-center justify-center gap-x-10 gap-y-2 px-6 py-3.5 text-center sm:px-10">
        {offerBanners.map((offer) => (
          <li key={offer.text} className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <span className="font-serif text-lg font-semibold tracking-wide sm:text-xl">{offer.text}</span>
            {offer.ctaLabel && offer.href && (
              <a href={offer.href} className="text-[11px] font-medium uppercase tracking-[0.16em] underline underline-offset-4 hover:text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                {offer.ctaLabel}
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
