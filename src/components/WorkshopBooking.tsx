import { useEffect, useRef } from 'react'
import { workshopCollage } from '../content/homeProof'
import Button from './ui/Button'

const TITLE_LINES = ['Create', 'Your Own', 'Candle']
const TITLE_COLOURS = ['text-[#d4a05a]', 'text-cream', 'text-[#d4a05a]']
/** Resting tilt (deg) and sideways nudge (% of card width) of each stacked card, bottom to top. */
const TILTS = [-10, 6, -5, 4, -2]
const NUDGES = [-6, 5, -3, 4, 0]
/** Each card rises over CARD_SPAN of the scroll, the next one starting CARD_GAP after it; the button fades in at the end. */
const CARD_GAP = 0.14
const CARD_SPAN = 0.28
const CTA_START = 0.84
const CTA_SPAN = 0.14

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const easeOut = (t: number) => 1 - (1 - t) ** 3

/**
 * Pinned while you scroll: the giant title stays put and the workshop photos fly up from below one after another,
 * landing as a tilted stack, then the booking button fades in. Without motion (or with reduced motion) the section
 * is one screen tall and shows the finished stack.
 */
export default function WorkshopBooking() {
  const sectionRef = useRef<HTMLElement>(null)
  const cards = workshopCollage.slice(0, TILTS.length)

  useEffect(() => {
    const section = sectionRef.current
    if (!section) return
    const cardNodes = [...section.querySelectorAll<HTMLElement>('[data-card]')]
    const cta = section.querySelector<HTMLElement>('[data-cta]')
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0

    const render = () => {
      frame = 0
      const travel = section.offsetHeight - window.innerHeight
      const progress = reduced.matches || travel <= 0 ? 1 : clamp(-section.getBoundingClientRect().top / travel)
      cardNodes.forEach((node, index) => {
        const rise = easeOut(clamp((progress - index * CARD_GAP) / CARD_SPAN))
        node.style.transform = `translate(${NUDGES[index]}%, ${(1 - rise) * 160}%) rotate(${TILTS[index]}deg)`
      })
      if (cta) {
        const show = clamp((progress - CTA_START) / CTA_SPAN)
        cta.style.opacity = String(show)
        cta.style.transform = `translateY(${(1 - show) * 24}px)`
        cta.style.pointerEvents = show > 0.6 ? 'auto' : 'none'
      }
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(render) }

    render()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    reduced.addEventListener('change', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      reduced.removeEventListener('change', schedule)
    }
  }, [])

  if (cards.length === 0) return null

  return (
    <section ref={sectionRef} id="workshops" aria-labelledby="workshop-booking-heading" className="relative h-[400svh] scroll-mt-28 bg-cocoa motion-reduce:h-auto">
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        <h2 id="workshop-booking-heading" className="absolute inset-0 m-0 flex select-none flex-col items-center justify-between pb-44 pt-28 font-serif font-medium uppercase leading-[0.9] tracking-[-0.01em] text-[min(17vw,26vh)] sm:justify-center sm:pb-0 sm:pt-16">
          {TITLE_LINES.map((line, index) => <span key={line} className={`block ${TITLE_COLOURS[index]}`}>{line}</span>)}
        </h2>

        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center pt-16">
          {cards.map((card, index) => (
            <figure
              key={card.src}
              data-card
              className="absolute m-0 aspect-[3/4] w-[48vw] max-w-[320px] sm:w-[62vw] overflow-hidden rounded-3xl border-[6px] border-cream bg-beige shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)] will-change-transform"
              style={{ transform: `translate(${NUDGES[index]}%, 0) rotate(${TILTS[index]}deg)` }}
            >
              <img src={card.src} alt={card.alt} loading="lazy" decoding="async" className="h-full w-full object-cover" />
              <figcaption className="absolute inset-x-3 bottom-3 rounded-xl border border-white/15 bg-black/30 px-3 py-2.5 text-center text-xs font-medium uppercase tracking-[0.12em] text-cream backdrop-blur-md sm:text-base">{card.label}</figcaption>
            </figure>
          ))}
        </div>

        <div data-cta className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-4 bg-gradient-to-t from-cocoa from-60% to-transparent px-6 pb-8 pt-20 text-center" style={{ opacity: 0 }}>
          <p className="m-0 max-w-[60ch] font-serif text-xl italic leading-snug text-cream/90 sm:text-2xl">Learn, experiment and create something uniquely yours.</p>
          <Button href="/workshops" variant="light">Book a workshop <span aria-hidden="true">→</span></Button>
        </div>
      </div>
    </section>
  )
}
