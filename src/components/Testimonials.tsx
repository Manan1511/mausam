import { corporateReviews, testimonials } from '../content/homeProof'
import Carousel from './ui/Carousel'
import { Icon } from './ui/icons'
import SectionHeading from './ui/SectionHeading'

function Stars({ rating }: { rating: number }) {
  return (
    <div role="img" aria-label={`${rating} out of 5 stars`} className="flex gap-1 text-star">
      {Array.from({ length: 5 }, (_, index) => (
        <svg key={index} aria-hidden="true" viewBox="0 0 24 24" className={`h-6 w-6 ${index < rating ? 'fill-current' : 'fill-none stroke-current'}`} strokeWidth="1.5">
          <path d="M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.8l6-.8z" />
        </svg>
      ))}
    </div>
  )
}

type Review = { key: string; rating?: number; text: string; author: string; tag: string }

/** Customer and brand reviews, shown only when real entries exist in homeProof.ts. */
export default function Testimonials() {
  const reviews: Review[] = [
    ...testimonials.map((item) => ({ key: `t-${item.author}-${item.text.slice(0, 20)}`, rating: item.rating, text: item.text, author: item.author, tag: item.source === 'google' ? 'Google review' : item.brand ?? 'Brand' })),
    ...corporateReviews.map((item) => ({ key: `c-${item.brand}-${item.quote.slice(0, 20)}`, text: item.quote, author: item.person ?? item.brand, tag: item.person ? item.brand : 'Brand partner' })),
  ]
  if (reviews.length === 0) return null

  return (
    <section aria-labelledby="reviews-heading" className="bg-cream py-14 sm:py-20">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-8">
        <SectionHeading id="reviews-heading" label="Mausam Artwork" title="Reviews" subtitle="Loved by our Customers" className="mb-10 [&_h2]:text-[clamp(2.75rem,6vw,4.5rem)]" />
        <Carousel label="Customer reviews" itemClass="w-[86%] sm:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-3rem)/4)]">
          {reviews.map((review) => (
            <figure key={review.key} className="m-0 flex h-full flex-col justify-between rounded-2xl border border-border bg-surface p-6">
              <div>
                {review.rating && <Stars rating={review.rating} />}
                <blockquote className="m-0 mt-4 font-serif text-xl italic leading-snug text-ink"><p className="m-0">“{review.text}”</p></blockquote>
              </div>
              <figcaption className="mt-6 flex items-center gap-3">
                <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-beige font-serif text-xl text-ink">{review.author.charAt(0).toUpperCase()}</span>
                <span>
                  <span className="block font-serif text-lg leading-tight text-ink">{review.author}</span>
                  <span className="mt-0.5 flex items-center gap-1 text-sm text-muted">{review.tag}{review.tag === 'Google review' && <Icon name="check" className="h-3.5 w-3.5" />}</span>
                </span>
              </figcaption>
            </figure>
          ))}
        </Carousel>
      </div>
    </section>
  )
}
