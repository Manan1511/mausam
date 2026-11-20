import { useWorkshopInquiry } from '../hooks/useWorkshopInquiry'
import { BotanicalDivider, BotanicalSprig } from './BotanicalGraphics'

const WORKSHOP_TOPICS = ['Upcoming sessions', 'Availability', 'Booking details']

export default function WorkshopPage() {
  const inquiryHref = useWorkshopInquiry()

  return (
    <main className="bg-cream text-ink">
      <nav aria-label="Breadcrumb" className="border-b border-border px-5 py-4 sm:px-8 lg:px-10">
        <ol className="mx-auto flex max-w-[1440px] items-center gap-3 p-0 text-xs text-muted sm:text-sm">
          <li><a href="/" className="underline underline-offset-4 hover:text-ink">Home</a></li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-ink">Book a workshop</li>
        </ol>
      </nav>

      <section aria-labelledby="workshop-page-title" className="mx-auto grid max-w-[1440px] lg:min-h-[600px] lg:grid-cols-[0.9fr_1.1fr]">
        <div className="flex flex-col items-start justify-center px-6 py-12 sm:px-10 sm:py-16 lg:px-14 lg:py-20">
          <h1 id="workshop-page-title" className="m-0 max-w-[12ch] font-serif text-4xl font-normal leading-[1.02] text-ink sm:text-5xl lg:text-6xl">
            Make something beautiful with us.
          </h1>
          <p className="mb-0 mt-5 max-w-[48ch] text-sm leading-6 text-muted sm:text-base sm:leading-7">
            Ask the atelier about upcoming workshops, availability, and booking details. We’ll share the latest information with you directly.
          </p>
          <div className="mt-7 flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
            {inquiryHref ? (
              <a
                href={inquiryHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 items-center justify-center gap-3 bg-ink px-7 text-[11px] font-medium uppercase tracking-[0.12em] text-white transition-colors hover:bg-[#484139] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Enquire on WhatsApp <span aria-hidden="true" className="text-base">→</span>
              </a>
            ) : (
              <a
                href="#story"
                className="inline-flex min-h-12 items-center justify-center gap-3 bg-ink px-7 text-[11px] font-medium uppercase tracking-[0.12em] text-white transition-colors hover:bg-[#484139] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Contact the atelier <span aria-hidden="true" className="text-base">→</span>
              </a>
            )}
            <a href="/#shop" className="inline-flex min-h-12 items-center justify-center border border-border px-6 text-[11px] font-medium uppercase tracking-[0.12em] text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
              Explore creations
            </a>
          </div>
          <p className="mb-0 mt-5 max-w-[46ch] text-xs leading-5 text-muted">
            An inquiry does not confirm a booking or reserve a place. The atelier will confirm the details with you.
          </p>
        </div>

        <div className="relative min-h-[300px] overflow-hidden bg-beige sm:min-h-[420px] lg:min-h-full">
          <img
            src="/images/products/hero-lifestyle.webp"
            alt="Mausam candles and floral keepsakes arranged together"
            loading="eager"
            decoding="async"
            fetchPriority="high"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div aria-hidden="true" className="absolute inset-0 bg-ink/10" />
          <BotanicalSprig className="pointer-events-none absolute bottom-5 right-3 h-44 w-40 text-cream/90 drop-shadow-sm sm:bottom-8 sm:right-6 sm:h-60 sm:w-52" />
        </div>
      </section>

      <section aria-labelledby="workshop-questions-title" className="border-y border-border bg-[#f7f5f1] px-6 py-12 sm:px-10 sm:py-16 lg:py-20">
        <div className="mx-auto grid max-w-[1200px] gap-8 md:grid-cols-[0.8fr_1.2fr] md:gap-12">
          <div>
            <BotanicalDivider className="mb-5 h-7 w-44 text-gold/80" />
            <h2 id="workshop-questions-title" className="m-0 max-w-[15ch] font-serif text-3xl font-normal leading-tight text-ink sm:text-4xl">
              Ask the atelier.
            </h2>
            <p className="mb-0 mt-3 max-w-[42ch] text-sm leading-6 text-muted">
              Get in touch to learn what’s available and how to book.
            </p>
          </div>
          <div>
            <ul className="m-0 grid list-none border-y border-border p-0 sm:grid-cols-3">
              {WORKSHOP_TOPICS.map((topic) => (
                <li key={topic} className="border-b border-border py-4 text-sm text-ink last:border-b-0 sm:border-b-0 sm:border-r sm:px-4 sm:first:pl-0 sm:last:border-r-0 sm:last:pr-0">
                  {topic}
                </li>
              ))}
            </ul>
            <a href={inquiryHref ?? '#story'} target={inquiryHref ? '_blank' : undefined} rel={inquiryHref ? 'noopener noreferrer' : undefined} className="mt-5 inline-flex min-h-11 items-center gap-2 text-xs font-medium uppercase tracking-[0.1em] text-ink underline underline-offset-4 hover:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
              {inquiryHref ? 'Start a workshop inquiry' : 'Find atelier contact details'}
              <span aria-hidden="true">→</span>
            </a>
          </div>
        </div>
      </section>
    </main>
  )
}
