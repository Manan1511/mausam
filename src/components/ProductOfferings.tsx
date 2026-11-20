const COLLECTIONS = [
  { id: 'candles', title: 'Candles', image: '/images/products/candle-marigold-urli.webp', alt: 'Marigold floral candle in a scalloped urli' },
  { id: 'bouquets', title: 'Bouquets', image: '/images/products/bouquet-english-roses.webp', alt: 'Everlasting rose bouquet in pink and peach tones' },
  { id: 'diffusers', title: 'Diffusers', image: '/images/products/category-diffusers-cover.webp', alt: 'Glass hanging diffusers with wooden caps and scent labels' },
  { id: 'home-decor', title: 'Home décor', image: '/images/products/candle-curated-box.webp', alt: 'Floral candle styled like a lotus pond in a gift box' },
] as const

export default function ProductOfferings() {
  return (
    <section id="offerings" className="scroll-mt-28 bg-white py-14 sm:py-18 lg:py-24">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="mb-8 grid grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-2 sm:mb-10 sm:grid-cols-[minmax(0,1fr)_10rem] lg:mb-12 lg:grid-cols-[minmax(0,1fr)_14rem]">
          <div>
            <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.18em] text-muted sm:text-[11px]">Explore our collections</p>
            <h2 className="m-0 max-w-[20ch] font-serif text-3xl font-normal leading-[1.05] text-ink sm:text-4xl lg:text-5xl">Shop by collection</h2>
            <a href="#shop" className="mt-4 inline-flex min-h-11 w-fit items-center border-b border-ink text-[10px] font-medium uppercase tracking-[0.1em] text-ink hover:text-muted sm:text-xs">
              View all products <span aria-hidden="true" className="ml-3 text-base">→</span>
            </a>
          </div>
          <img
            src="/images/decorative/botanical-blossoms-01.webp"
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            className="h-36 w-full object-contain sm:h-48 lg:h-56"
          />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4 lg:gap-6">
          {COLLECTIONS.map((collection) => (
            <a key={collection.id} href={`#shop/${collection.id}`} className="group relative block min-w-0 overflow-hidden bg-cream text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink">
              <div className="aspect-[4/5] overflow-hidden sm:aspect-[5/6]">
                <img src={collection.image} alt={collection.alt} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
              </div>
              <div className="absolute inset-x-0 bottom-0 flex min-h-[76px] items-center justify-between gap-2 bg-cream/95 px-3 py-3 sm:px-5 sm:py-4">
                <span className="font-serif text-xl leading-none sm:text-2xl">{collection.title}</span>
                <span aria-hidden="true" className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-border text-lg transition-colors group-hover:border-ink group-hover:bg-ink group-hover:text-white">↗</span>
              </div>
            </a>
          ))}
        </div>
      </div>
    </section>
  )
}
