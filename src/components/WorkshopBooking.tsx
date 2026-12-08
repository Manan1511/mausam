import { workshopCollage, workshopStats } from '../content/homeProof'

const STAT_TILES = [
  { key: 'workshopsConducted', label: 'Workshops conducted' },
  { key: 'participants', label: 'Participants to date' },
  { key: 'successRate', label: 'Success rate' },
] as const

// Absolute positions for the tilted-print collage on md+; below md it is a plain grid.
const COLLAGE_SLOTS = [
  'md:left-0 md:top-[6%] md:w-[44%] md:aspect-[4/5] md:-rotate-3',
  'md:right-[2%] md:top-0 md:w-[38%] md:aspect-square md:rotate-[2.5deg]',
  'md:left-[28%] md:bottom-0 md:w-[42%] md:aspect-[4/3] md:rotate-1 md:z-10',
  'md:right-0 md:bottom-[6%] md:w-[28%] md:aspect-[3/4] md:-rotate-2',
  'md:left-[1%] md:bottom-[2%] md:w-[24%] md:aspect-square md:rotate-3',
]

export default function WorkshopBooking() {
  const stats = STAT_TILES.filter((tile) => workshopStats[tile.key])
  const photos = workshopCollage.slice(0, COLLAGE_SLOTS.length)

  return (
    <section id="workshops" aria-labelledby="workshop-booking-heading" className="scroll-mt-28 overflow-hidden bg-ink text-cream">
      <div className="mx-auto grid max-w-[1440px] items-center gap-10 px-6 py-14 sm:px-10 sm:py-18 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16 lg:px-16 lg:py-24">
        <div>
          <h2 id="workshop-booking-heading" className="m-0 max-w-[14ch] font-serif text-4xl font-semibold leading-[1.02] text-cream sm:text-5xl lg:text-6xl">
            Make something beautiful with us.
          </h2>
          <p className="mb-0 mt-5 max-w-[44ch] text-sm leading-6 text-cream/80 sm:text-base sm:leading-7">
            Ask the atelier about upcoming sessions, availability, and booking details.
          </p>

          {stats.length > 0 && (
            <dl className="m-0 mt-9 grid grid-cols-3 gap-4 border-t border-cream/20 pt-7 sm:gap-8">
              {stats.map((tile) => (
                <div key={tile.key}>
                  <dd className="m-0 font-serif text-4xl font-semibold leading-none text-gold sm:text-5xl lg:text-6xl">{workshopStats[tile.key]}</dd>
                  <dt className="mt-2 text-[11px] font-medium uppercase tracking-[0.14em] text-cream/70">{tile.label}</dt>
                </div>
              ))}
            </dl>
          )}

          <a
            href="/workshops"
            className="mt-9 inline-flex min-h-12 items-center justify-center gap-3 bg-cream px-8 text-[11px] font-medium uppercase tracking-[0.14em] text-ink transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream"
          >
            Book a workshop <span aria-hidden="true" className="text-base">→</span>
          </a>
        </div>

        <div className="grid grid-cols-2 gap-3 md:relative md:block md:aspect-[5/4] md:gap-0">
          {photos.map((photo, index) => (
            <figure key={photo.src} className={`m-0 overflow-hidden border-[6px] border-cream bg-cream shadow-[0_18px_40px_-18px_rgba(0,0,0,0.7)] md:absolute ${COLLAGE_SLOTS[index]} ${index === 0 ? 'col-span-2 aspect-[4/3] md:col-span-1' : 'aspect-square'}`}>
              <img src={photo.src} alt={photo.alt} loading="lazy" decoding="async" className="h-full w-full object-cover" />
            </figure>
          ))}
        </div>
      </div>
    </section>
  )
}
