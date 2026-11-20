export default function WorkshopBooking() {
  return (
    <section id="workshops" aria-labelledby="workshop-booking-heading" className="scroll-mt-28 overflow-hidden bg-ink text-cream">
      <div className="mx-auto grid max-w-[1440px] lg:grid-cols-[1fr_minmax(0,520px)]">
        <div className="flex justify-center lg:order-2">
          <div className="relative aspect-square w-full max-w-[520px] overflow-hidden bg-[#eee9e1]">
            <img
              src="/images/products/hero-lifestyle.webp"
              alt="Mausam candles and floral keepsakes arranged together"
              width={1000}
              height={1000}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div aria-hidden="true" className="absolute inset-0 bg-ink/10" />
            <img
              src="/images/decorative/botanical-blossoms-03.webp"
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className="absolute bottom-2 right-2 h-36 w-24 object-contain drop-shadow-sm sm:bottom-6 sm:right-6 sm:h-48 sm:w-32"
            />
          </div>
        </div>

        <div className="flex flex-col items-start justify-center px-6 py-10 sm:px-10 sm:py-14 lg:px-14 lg:py-20">
          <h2 id="workshop-booking-heading" className="m-0 max-w-[18ch] font-serif text-3xl font-normal leading-[1.05] text-cream sm:text-4xl lg:text-5xl">
            Make something beautiful with us.
          </h2>
          <p className="mb-0 mt-4 max-w-[48ch] text-sm leading-6 text-cream/80 sm:text-base sm:leading-7">
            Ask the atelier about upcoming sessions, availability, and booking details.
          </p>
          <a
            href="/workshops"
            className="mt-7 inline-flex min-h-12 items-center justify-center gap-3 bg-cream px-7 text-[11px] font-medium uppercase tracking-[0.12em] text-ink transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream"
          >
            Book a workshop <span aria-hidden="true" className="text-base">→</span>
          </a>
        </div>
      </div>
    </section>
  )
}
