import { useEffect, useRef, useState } from 'react'
import { corporateReviews } from '../content/homeProof'

const AUTO_ADVANCE_MS = 5500

function Arrow({ direction }: { direction: 'prev' | 'next' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={direction === 'prev' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
    </svg>
  )
}

export default function ClientReviews() {
  const trackRef = useRef<HTMLUListElement>(null)
  const [paused, setPaused] = useState(false)

  function scrollByCard(direction: 1 | -1) {
    const track = trackRef.current
    if (!track) return
    const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4
    if (direction === 1 && atEnd) {
      track.scrollTo({ left: 0, behavior: 'smooth' })
      return
    }
    track.scrollBy({ left: direction * track.clientWidth * 0.8, behavior: 'smooth' })
  }

  useEffect(() => {
    if (paused || corporateReviews.length < 2) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => scrollByCard(1), AUTO_ADVANCE_MS)
    return () => window.clearInterval(timer)
  }, [paused])

  if (corporateReviews.length === 0) return null

  return (
    <section
      aria-roledescription="carousel"
      aria-labelledby="client-reviews-heading"
      className="bg-cream py-14 sm:py-18 lg:py-20"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="mb-8 flex items-end justify-between gap-4 sm:mb-10">
          <h2 id="client-reviews-heading" className="m-0 max-w-[26ch] font-serif text-3xl font-semibold leading-[1.05] text-ink sm:text-4xl lg:text-5xl">
            Brands we have worked with
          </h2>
          <div className="hidden shrink-0 gap-2 sm:flex">
            <button type="button" onClick={() => scrollByCard(-1)} aria-label="Previous review" className="inline-flex h-11 w-11 items-center justify-center border border-border text-ink hover:border-ink hover:bg-ink hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
              <Arrow direction="prev" />
            </button>
            <button type="button" onClick={() => scrollByCard(1)} aria-label="Next review" className="inline-flex h-11 w-11 items-center justify-center border border-border text-ink hover:border-ink hover:bg-ink hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
              <Arrow direction="next" />
            </button>
          </div>
        </div>

        <ul ref={trackRef} className="m-0 flex list-none snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth p-0 pb-2 [scrollbar-width:none] sm:gap-6 [&::-webkit-scrollbar]:hidden">
          {corporateReviews.map((review) => (
            <li key={`${review.brand}-${review.quote.slice(0, 24)}`} className="flex w-[86%] shrink-0 snap-start flex-col justify-between border border-border bg-white p-7 sm:w-[46%] sm:p-9 lg:w-[32%]">
              <blockquote className="m-0">
                <p className="m-0 font-serif text-xl font-medium leading-snug text-ink sm:text-2xl">“{review.quote}”</p>
              </blockquote>
              <div className="mt-8 flex items-center gap-4 border-t border-border pt-5">
                {review.logo && <img src={review.logo} alt="" loading="lazy" decoding="async" className="h-10 w-auto max-w-[96px] object-contain" />}
                <div>
                  <p className="m-0 text-xs font-semibold uppercase tracking-[0.14em] text-ink">{review.brand}</p>
                  {review.person && <p className="m-0 mt-1 text-xs text-muted">{review.person}</p>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
