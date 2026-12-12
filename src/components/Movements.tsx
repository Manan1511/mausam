import { movements } from '../content/homeProof'
import type { MovementClip } from '../content/homeProof'
import SectionHeading from './ui/SectionHeading'

/** Fewer clips than this would leave a gap in the loop on a wide screen, so the list is repeated to fill it. */
const MIN_CARDS_PER_LOOP = 6
const SECONDS_PER_CARD = 6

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

/**
 * Vertical clip cards (photo or video) listed in homeProof.ts, drifting sideways in an endless loop.
 * Pauses on hover or focus; with reduced motion it stays still and scrolls by hand. Hidden when the list is empty.
 */
export default function Movements() {
  if (movements.length === 0) return null

  const repeats = Math.ceil(MIN_CARDS_PER_LOOP / movements.length)
  const loop = Array.from({ length: repeats }, () => movements).flat()
  const copy = (hidden: boolean) => (
    <ul
      className="m-0 flex list-none gap-4 p-0 pr-4 motion-reduce:pr-0"
      {...(hidden ? { 'aria-hidden': true, inert: true } : {})}
    >
      {loop.map((clip, index) => <li key={`${clip.title}-${index}`}><ClipCard clip={clip} /></li>)}
    </ul>
  )

  return (
    <section aria-labelledby="movements-heading" className="bg-cream py-14 sm:py-20">
      <div className="mx-auto max-w-[1100px] px-4 sm:px-8">
        <SectionHeading id="movements-heading" title="Movements with Mausam" subtitle="A little glimpse into our world of candles." className="mb-10 [&_p]:text-lg [&_p>span]:hidden" />
      </div>
      <div
        role="region"
        aria-label="Movements with Mausam"
        className="marquee overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)] motion-reduce:overflow-x-auto motion-reduce:[mask-image:none]"
      >
        <div className="marquee-track flex" style={{ '--marquee-duration': `${loop.length * SECONDS_PER_CARD}s` } as React.CSSProperties}>
          {copy(false)}
          <div className="contents motion-reduce:hidden">{copy(true)}</div>
        </div>
      </div>
    </section>
  )
}
