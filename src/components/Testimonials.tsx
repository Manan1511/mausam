import { testimonials } from '../content/homeProof'

function Stars({ rating }: { rating: number }) {
  return (
    <div role="img" aria-label={`${rating} out of 5 stars`} className="flex gap-0.5 text-gold">
      {Array.from({ length: 5 }, (_, index) => (
        <svg key={index} aria-hidden="true" viewBox="0 0 24 24" className={`h-4 w-4 ${index < rating ? 'fill-current' : 'fill-none stroke-current'}`} strokeWidth="1.5">
          <path d="M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.8l6-.8z" />
        </svg>
      ))}
    </div>
  )
}

export default function Testimonials() {
  if (testimonials.length === 0) return null

  return (
    <section aria-labelledby="testimonials-heading" className="bg-cream py-14 sm:py-18 lg:py-24">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <h2 id="testimonials-heading" className="m-0 mb-8 max-w-[18ch] font-serif text-3xl font-semibold leading-[1.05] text-ink sm:mb-12 sm:text-4xl lg:text-5xl">
          Words from our customers
        </h2>
        <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
          {testimonials.map((item) => (
            <li key={`${item.author}-${item.text.slice(0, 24)}`} className="flex flex-col justify-between border border-border bg-white p-7 sm:p-8">
              <div>
                {item.rating && <Stars rating={item.rating} />}
                <p className="m-0 mt-4 text-[15px] leading-7 text-ink">{item.text}</p>
              </div>
              <div className="mt-7 flex items-center justify-between gap-3 border-t border-border pt-4">
                <p className="m-0 text-sm font-semibold text-ink">{item.author}</p>
                <p className="m-0 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">
                  {item.source === 'google' ? 'Google review' : item.brand}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
