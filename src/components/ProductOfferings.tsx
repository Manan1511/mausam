const COLLECTIONS = [
  { id: 'candles', title: 'Candles', image: '/images/products/candle-marigold-urli.webp', alt: 'Marigold floral candle in a scalloped urli' },
  { id: 'bouquets', title: 'Bouquets', image: '/images/products/bouquet-english-roses.webp', alt: 'Everlasting rose bouquet in pink and peach tones' },
  { id: 'diffusers', title: 'Diffusers', image: '/images/products/category-diffusers-cover.webp', alt: 'Glass hanging diffusers with wooden caps and scent labels' },
  { id: 'home-decor', title: 'Home décor', image: '/images/products/candle-curated-box.webp', alt: 'Floral candle styled like a lotus pond in a gift box' },
] as const

export default function ProductOfferings() {
  return (
    <section id="offerings" aria-labelledby="collections-heading" className="scroll-mt-28 bg-white py-14 sm:py-18 lg:py-24">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <h2 id="collections-heading" className="m-0 mb-8 font-serif text-3xl font-semibold leading-[1.05] text-ink sm:mb-12 sm:text-4xl lg:text-5xl">
          Shop by collection
        </h2>

        <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4 lg:gap-6">
          {COLLECTIONS.map((collection) => (
            <a key={collection.id} href={`#shop/${collection.id}`} className="group relative block min-w-0 overflow-hidden bg-beige text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink">
              <div className="aspect-[3/4] overflow-hidden">
                <img src={collection.image} alt={collection.alt} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
              </div>
              <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/10 to-transparent" />
              <h3 className="absolute inset-x-0 bottom-0 m-0 px-4 pb-5 font-serif text-2xl font-semibold leading-none sm:px-6 sm:pb-7 sm:text-4xl">
                {collection.title}
              </h3>
            </a>
          ))}
        </div>
      </div>
    </section>
  )
}
