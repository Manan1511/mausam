import { experiences } from '../content/homeProof'
import Button from './ui/Button'

/** Live Stations and Workshops, each under its own heading with a photo. Hidden when the list is empty. */
export default function Experiences() {
  if (experiences.length === 0) return null

  return (
    <section aria-label="Live stations and workshops" className="bg-cream py-14 sm:py-20">
      <div className="mx-auto grid max-w-[1200px] gap-12 px-4 sm:px-8 md:grid-cols-2 md:gap-10">
        {experiences.map((item) => (
          <article key={item.title} className="flex flex-col">
            <img src={item.image} alt={item.alt} loading="lazy" decoding="async" className="aspect-[4/3] w-full rounded-2xl object-cover" />
            <h2 className="m-0 mt-6 font-serif text-[clamp(2rem,4vw,3rem)] font-medium leading-none text-ink">{item.title}</h2>
            <p className="mb-6 mt-3 max-w-[44ch] font-serif text-xl leading-snug text-ink/85">{item.text}</p>
            <Button href={item.href} variant="outline" className="mt-auto self-start">{item.cta} <span aria-hidden="true">→</span></Button>
          </article>
        ))}
      </div>
    </section>
  )
}
