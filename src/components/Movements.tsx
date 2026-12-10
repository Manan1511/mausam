import { movements } from '../content/homeProof'
import Carousel from './ui/Carousel'
import SectionHeading from './ui/SectionHeading'

/** Vertical clip cards (photo or video) listed in homeProof.ts. Hidden when the list is empty. */
export default function Movements() {
  if (movements.length === 0) return null

  return (
    <section aria-labelledby="movements-heading" className="bg-cream py-14 sm:py-20">
      <div className="mx-auto max-w-[1100px] px-4 sm:px-8">
        <SectionHeading id="movements-heading" title="Movements with Mausam" subtitle="A little glimpse into our world of candles." className="mb-10 [&_p]:text-lg [&_p>span]:hidden" />
        <Carousel label="Movements with Mausam" itemClass="w-[72%] sm:w-[calc((100%-2rem)/3)]">
          {movements.map((clip) => (
            <figure key={clip.title} className="m-0">
              <div className="aspect-[5/8] overflow-hidden rounded-2xl bg-beige">
                {clip.video
                  ? <video src={clip.video} poster={clip.poster} controls playsInline preload="none" aria-label={clip.title} className="h-full w-full object-cover" />
                  : <img src={clip.poster} alt={clip.title} loading="lazy" decoding="async" className="h-full w-full object-cover" />}
              </div>
              <figcaption className="mt-3 text-center font-serif text-xl font-medium text-ink">{clip.title}</figcaption>
            </figure>
          ))}
        </Carousel>
      </div>
    </section>
  )
}
