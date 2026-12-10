import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './icons'

/** Scroll-snap carousel with previous/next arrows and page dots. `itemClass` sets each slide's width. */
export default function Carousel({ label, itemClass, children }: { label: string; itemClass: string; children: ReactNode }) {
  const trackRef = useRef<HTMLUListElement>(null)
  const [page, setPage] = useState(0)
  const [pages, setPages] = useState(1)
  const items = Children.toArray(children)

  const measure = useCallback(() => {
    const track = trackRef.current
    if (!track) return
    const count = Math.max(1, Math.round(track.scrollWidth / track.clientWidth))
    setPages(count)
    const maxScroll = track.scrollWidth - track.clientWidth
    setPage(maxScroll <= 0 ? 0 : Math.round((track.scrollLeft / maxScroll) * (count - 1)))
  }, [])

  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure, items.length])

  function go(direction: 1 | -1) {
    const track = trackRef.current
    if (!track) return
    const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4
    if (direction === 1 && atEnd) track.scrollTo({ left: 0, behavior: 'smooth' })
    else track.scrollBy({ left: direction * track.clientWidth * 0.9, behavior: 'smooth' })
  }

  return (
    <div role="region" aria-roledescription="carousel" aria-label={label}>
      <ul ref={trackRef} onScroll={measure} className="m-0 flex list-none snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth p-0 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((item, index) => <li key={index} className={`shrink-0 snap-start ${itemClass}`}>{item}</li>)}
      </ul>
      {pages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-5">
          <button type="button" onClick={() => go(-1)} aria-label="Previous" className="inline-flex h-11 w-11 items-center justify-center text-ink transition duration-200 hover:-translate-x-1 hover:text-maroon"><Icon name="arrow" className="h-6 w-6 rotate-180" /></button>
          <div aria-hidden="true" className="flex items-center gap-2">
            {Array.from({ length: pages }, (_, index) => <span key={index} className={`h-2.5 rounded-full border border-ink transition-all duration-300 ${index === page ? 'w-6 bg-ink' : 'w-2.5'}`} />)}
          </div>
          <button type="button" onClick={() => go(1)} aria-label="Next" className="inline-flex h-11 w-11 items-center justify-center text-ink transition duration-200 hover:translate-x-1 hover:text-maroon"><Icon name="arrow" className="h-6 w-6" /></button>
        </div>
      )}
    </div>
  )
}
