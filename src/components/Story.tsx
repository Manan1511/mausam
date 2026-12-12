/**
 * Short brand story between the hero and the shop tabs. Copy is deliberately limited to what the
 * catalogue already shows (candles, everlasting bouquets, keepsakes, gifting, workshops).
 * Replace these lines with the real founder story when it is ready.
 */
const LINES = [
  'Mausam Artwork is a studio for handcrafted candles, everlasting bouquets and keepsake gifts.',
  'Each piece is made by hand, in small batches, to mark the moments worth remembering.',
]

export default function Story() {
  return (
    <section aria-labelledby="story-heading" className="px-6 py-14 sm:py-20">
      <div className="mx-auto flex max-w-2xl flex-col items-center gap-5 text-center">
        <h2 id="story-heading" className="m-0 text-xs font-medium uppercase tracking-[0.3em] text-ink/80">Our Story</h2>
        <span aria-hidden="true" className="h-px w-14 bg-ink/40" />
        {LINES.map((line) => (
          <p key={line} className="m-0 font-serif text-[1.35rem] italic leading-[1.55] text-ink/90 sm:text-2xl">{line}</p>
        ))}
      </div>
    </section>
  )
}
