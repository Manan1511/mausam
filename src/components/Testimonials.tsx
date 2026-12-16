import { corporateReviews, testimonials } from '../content/homeProof'
import Marquee from './ui/Marquee'
import SectionHeading from './ui/SectionHeading'
import Stars from './ui/Stars'
import { Icon } from './ui/icons'

type Review = { key: string; rating?: number; text: string; author: string; tag: string }

const SOURCE_TAG = { google: 'Google review', customer: 'Customer' } as const

/** Customer and brand reviews drifting sideways (opposite way to the brand logos). Shown only when homeProof.ts has entries. */
export default function Testimonials() {
  const reviews: Review[] = [
    ...testimonials.map((item) => ({ key: `t-${item.author}-${item.text.slice(0, 20)}`, rating: item.rating, text: item.text, author: item.author, tag: item.source === 'corporate' ? item.brand ?? 'Brand' : SOURCE_TAG[item.source] })),
    ...corporateReviews.map((item) => ({ key: `c-${item.brand}-${item.quote.slice(0, 20)}`, text: item.quote, author: item.person ?? item.brand, tag: item.person ? item.brand : 'Brand partner' })),
  ]
  if (reviews.length === 0) return null

  return (
    <section aria-labelledby="reviews-heading" className="bg-cream pb-14 pt-10 sm:pb-20 sm:pt-14">
      <div className="mx-auto max-w-[1100px] px-4 sm:px-8">
        <SectionHeading id="reviews-heading" label="Mausam Artwork" title="Customer Reviews" subtitle="Loved by our customers." className="mb-10 [&_p]:text-lg [&_p>span]:hidden" />
      </div>
      <Marquee
        label="Customer reviews"
        reverse
        secondsPerItem={9}
        items={reviews.map((review) => (
          <figure key={review.key} className="m-0 flex w-[290px] flex-col justify-between rounded-2xl border border-border bg-surface p-6 sm:w-[340px]">
            <div>
              {review.rating && <Stars rating={review.rating} className="h-5 w-5" />}
              <blockquote className="m-0 mt-4 font-serif text-xl italic leading-snug text-ink"><p className="m-0">“{review.text}”</p></blockquote>
            </div>
            <figcaption className="mt-6 flex items-center gap-3">
              <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-beige font-serif text-xl text-ink">{review.author.charAt(0).toUpperCase()}</span>
              <span>
                <span className="block font-serif text-lg leading-tight text-ink">{review.author}</span>
                <span className="mt-0.5 flex items-center gap-1 text-sm text-muted">{review.tag}{review.tag === 'Google review' && <Icon name="check" className="h-3.5 w-3.5" />}</span>
              </span>
            </figcaption>
          </figure>
        ))}
      />
    </section>
  )
}
