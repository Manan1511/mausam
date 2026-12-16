import { brandPartners } from '../content/homeProof'
import type { BrandPartner } from '../content/homeProof'
import Marquee from './ui/Marquee'
import SectionHeading from './ui/SectionHeading'
import Stars from './ui/Stars'

function BrandCard({ brand }: { brand: BrandPartner }) {
  return (
    <figure className="m-0 flex w-[210px] flex-col items-center rounded-2xl border border-border bg-surface px-6 pb-5 pt-6 sm:w-[250px]">
      <div className="flex h-24 w-full items-center justify-center sm:h-28">
        <img src={brand.logo} alt={brand.name} loading="lazy" decoding="async" className="max-h-full max-w-full object-contain" />
      </div>
      <figcaption className="mt-5 flex items-center gap-2">
        <Stars rating={brand.rating} className="h-4 w-4" />
        <span className="text-sm tabular-nums text-muted">{brand.rating.toFixed(1)}</span>
      </figcaption>
    </figure>
  )
}

/** Logos of the brands Mausam has worked with, drifting sideways, each with the rating they gave. Hidden when the list is empty. */
export default function BrandCollaborations() {
  if (brandPartners.length === 0) return null

  return (
    <section aria-labelledby="brands-heading" className="bg-cream pb-6 pt-14 sm:pt-20">
      <div className="mx-auto max-w-[1100px] px-4 sm:px-8">
        <SectionHeading id="brands-heading" label="Trusted by" title="Brand Collaborations" subtitle="Brands we have created with." className="mb-10 [&_p]:text-lg [&_p>span]:hidden" />
      </div>
      <Marquee label="Brand collaborations" items={brandPartners.map((brand) => <BrandCard key={brand.name} brand={brand} />)} minItems={8} secondsPerItem={5} />
    </section>
  )
}
