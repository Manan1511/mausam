import { useEffect, useRef, useState } from 'react'
import { homeMetrics } from '../content/homeProof'

const COUNT_MS = 1600

/** Counts from 0 to `value` once the number scrolls into view (jumps straight to it with reduced motion). */
function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [shown, setShown] = useState(0)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(value); return }

    let frame = 0
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      const start = performance.now()
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / COUNT_MS)
        setShown(Math.round(value * (1 - (1 - t) ** 3)))
        if (t < 1) frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
    }, { threshold: 0.6 })
    observer.observe(node)
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [value])

  return <span ref={ref} aria-hidden="true">{shown.toLocaleString('en-IN')}</span>
}

/** Headline numbers from homeProof.ts, shown above the brand collaborations. Hidden when the list is empty. */
export default function Metrics() {
  if (homeMetrics.length === 0) return null

  return (
    <section aria-label="Mausam Artwork in numbers" className="bg-sand">
      <ul className="m-0 mx-auto grid max-w-[1200px] list-none gap-14 px-6 py-16 sm:py-20 md:grid-cols-3 md:gap-0 md:px-8">
        {homeMetrics.map((metric, index) => (
          <li key={metric.label} className={`flex flex-col items-center text-center md:px-6 ${index > 0 ? 'md:border-l md:border-ink/20' : ''}`}>
            <p className="m-0 flex items-start font-serif font-medium leading-none text-maroon">
              <span className="sr-only">{metric.value}{metric.suffix}</span>
              <span className="text-[clamp(4.5rem,9vw,7rem)]"><CountUp value={metric.value} /></span>
              {metric.suffix && <span aria-hidden="true" className="mt-[0.15em] font-light text-[clamp(2rem,4vw,3rem)] text-maroon/70">{metric.suffix}</span>}
            </p>
            <h3 className="m-0 mt-4 text-base font-medium uppercase tracking-[0.16em] text-ink sm:text-lg">{metric.label}</h3>
            <p className="mb-0 mt-3 max-w-[30ch] font-serif text-xl leading-snug text-ink/85">{metric.text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
