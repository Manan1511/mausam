import { workshopCollage, workshopStats, workshopVideo } from '../content/homeProof'
import Button from './ui/Button'

const STAT_TILES = [
  { key: 'workshopsConducted', label: 'Workshops conducted' },
  { key: 'participants', label: 'Participants to date' },
  { key: 'successRate', label: 'Success rate' },
] as const

/** Half text, half media. Uses a workshop video when one is listed in homeProof.ts, otherwise the first photo. */
export default function WorkshopBooking() {
  const stats = STAT_TILES.filter((tile) => workshopStats[tile.key])
  const photo = workshopCollage[0]

  return (
    <section id="workshops" aria-labelledby="workshop-booking-heading" className="scroll-mt-28 bg-surface">
      <div className="mx-auto grid max-w-[1440px] md:grid-cols-2">
        <div className="flex flex-col justify-center px-6 py-14 sm:px-12 lg:px-20">
          <p className="m-0 mb-5 text-xs font-medium uppercase tracking-[0.3em] text-ink/80">The Mausam Experience</p>
          <h2 id="workshop-booking-heading" className="m-0 font-serif text-[clamp(2rem,3.5vw,3.1rem)] font-medium leading-[1.05] text-ink">Create Your Own Candle</h2>
          <p className="mb-0 mt-5 max-w-[46ch] text-base leading-7 text-ink/85">
            Discover the joy of candle making with Mausam Artwork. Explore colours, floral designs and creative techniques as you bring your own handcrafted candle to life. Our workshops offer a space to learn, experiment and create something uniquely yours.
          </p>

          {stats.length > 0 && (
            <dl className="m-0 mt-8 grid grid-cols-3 gap-4 border-t border-border pt-6">
              {stats.map((tile) => (
                <div key={tile.key}>
                  <dd className="m-0 font-serif text-4xl font-medium leading-none text-maroon sm:text-5xl">{workshopStats[tile.key]}</dd>
                  <dt className="mt-2 text-xs font-medium uppercase tracking-[0.12em] text-muted">{tile.label}</dt>
                </div>
              ))}
            </dl>
          )}

          <div className="mt-8">
            <Button href="/workshops" variant="link" className="self-start">Explore our workshops <span aria-hidden="true">→</span></Button>
          </div>
        </div>

        {/* Square frame matches the stand-in photo (1000x1000), so nothing is cropped at any width. */}
        <div className="relative aspect-square bg-beige">
          {workshopVideo
            ? <video src={workshopVideo.src} poster={workshopVideo.poster} controls playsInline preload="none" aria-label="Candle making workshop" className="absolute inset-0 h-full w-full object-cover" />
            : photo && <img src={photo.src} alt={photo.alt} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />}
        </div>
      </div>
    </section>
  )
}
