import SectionHeading from './ui/SectionHeading'

const FEATURED = [
  { id: 'candles', title: 'Candles', image: '/images/products/candle-marigold-urli.webp', alt: 'Marigold floral candle in a scalloped urli' },
  { id: 'bouquets', title: 'Bouquets', image: '/images/products/bouquet-english-roses.webp', alt: 'Everlasting rose bouquet in pink and peach tones' },
] as const

const MORE = [
  { id: 'diffusers', title: 'Diffusers', image: '/images/products/category-diffusers-cover.webp', alt: 'Glass hanging diffusers with wooden caps and scent labels' },
  { id: 'home-decor', title: 'Home décor', image: '/images/products/candle-curated-box.webp', alt: 'Floral candle styled like a lotus pond in a gift box' },
] as const

/**
 * Collection tiles. By default the "More Collections" page (#all-collections, reached from the homepage's
 * "Discover More") with the ranges the homepage tabs don't cover; `all` adds candles and bouquets for the shop page, where `current` leaves out the range already open.
 */
export default function Collections({ all = false, current }: { all?: boolean; current?: string }) {
  const collections = (all ? [...FEATURED, ...MORE] : MORE).filter((collection) => collection.id !== current)
  return (
    <section aria-labelledby="collections-heading" className="bg-cream py-14 sm:py-20">
      <div className="mx-auto max-w-[1100px] px-4 sm:px-8">
        <SectionHeading id="collections-heading" title={all ? 'Our Collections' : 'More Collections'} />
        <p className="mb-0 mt-3 text-center text-base text-ink/80">Explore our handcrafted ranges.</p>
        <div className="mt-7 grid grid-cols-1 gap-3 sm:mt-9 sm:grid-cols-2 sm:gap-3 sm:[&>a:last-child:nth-child(odd)]:col-span-2">
          {collections.map((collection) => (
            <a key={collection.id} href={`#shop/${collection.id}`} className="group relative block aspect-[16/7] min-w-0 overflow-hidden rounded-2xl bg-beige focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink sm:aspect-[5/2]">
              <img src={collection.image} alt={collection.alt} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
              <span aria-hidden="true" className="absolute inset-0 bg-ink/30 transition-colors duration-500 group-hover:bg-ink/15" />
              <h3 className="absolute inset-0 m-0 flex items-center justify-center px-4 text-center transition-transform duration-500 group-hover:-translate-y-1 font-serif text-3xl font-semibold text-white sm:text-4xl">{collection.title}</h3>
            </a>
          ))}
        </div>
      </div>
    </section>
  )
}
