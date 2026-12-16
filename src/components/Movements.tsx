import { movements } from '../content/homeProof'
import type { MovementClip } from '../content/homeProof'
import Marquee from './ui/Marquee'
import SectionHeading from './ui/SectionHeading'

function ClipCard({ clip }: { clip: MovementClip }) {
  return (
    <figure className="m-0 w-[220px] shrink-0 sm:w-[260px]">
      <div className="aspect-[5/8] overflow-hidden rounded-2xl bg-beige">
        {clip.video
          ? <video src={clip.video} poster={clip.poster} controls playsInline preload="none" aria-label={clip.title} className="h-full w-full object-cover" />
          : <img src={clip.poster} alt={clip.title} loading="lazy" decoding="async" className="h-full w-full object-cover" />}
      </div>
      <figcaption className="mt-3 text-center font-serif text-xl font-medium text-ink">{clip.title}</figcaption>
    </figure>
  )
}

/** Vertical clip cards (photo or video) listed in homeProof.ts, drifting sideways. Hidden when the list is empty. */
export default function Movements() {
  if (movements.length === 0) return null

  return (
    <section aria-labelledby="movements-heading" className="bg-cream py-14 sm:py-20">
      <div className="mx-auto max-w-[1100px] px-4 sm:px-8">
        <SectionHeading id="movements-heading" title="Movements with Mausam" subtitle="A little glimpse into our world of candles." className="mb-10 [&_p]:text-lg [&_p>span]:hidden" />
      </div>
      <Marquee label="Movements with Mausam" items={movements.map((clip) => <ClipCard key={clip.title} clip={clip} />)} />
    </section>
  )
}
