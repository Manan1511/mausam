// Real, owner-supplied content for the homepage proof sections.
// Every list starts empty on purpose: a section renders only when it has real
// entries, so nothing on the site is invented. Fill these in with your own facts.

export interface OfferBanner {
  text: string
  ctaLabel?: string
  href?: string
}

export interface CorporateReview {
  brand: string
  /** Optional path under /public, e.g. '/images/clients/acme.webp'. */
  logo?: string
  quote: string
  /** Optional person and role, e.g. 'Priya S., Head of People'. */
  person?: string
}

export interface Testimonial {
  source: 'google' | 'corporate'
  author: string
  /** Brand name when source is 'corporate'. */
  brand?: string
  /** Whole stars, 1–5. */
  rating?: 1 | 2 | 3 | 4 | 5
  text: string
}

export interface WorkshopStats {
  /** Free text so it can read '120+' or '98%'. Leave undefined to hide a tile. */
  workshopsConducted?: string
  participants?: string
  successRate?: string
}

export interface CollageImage {
  src: string
  alt: string
}

export const offerBanners: OfferBanner[] = []

export const corporateReviews: CorporateReview[] = []

export const testimonials: Testimonial[] = []

export const workshopStats: WorkshopStats = {}

// Stand-in photos until the real workshop photos arrive: put them in
// public/images/workshops/ and list them here (first five are used).
export const workshopCollage: CollageImage[] = [
  { src: '/images/products/hero-lifestyle.webp', alt: 'Candles and floral keepsakes styled on a mirrored tray' },
  { src: '/images/products/candle-floating-petal.webp', alt: 'A botanical candle held in a glass vessel' },
  { src: '/images/products/bouquet-keepsake-arrangement.webp', alt: 'A preserved rose keepsake arrangement with pearls' },
  { src: '/images/products/candle-lotus-urli.webp', alt: 'A pink lotus candle in a scalloped vessel' },
  { src: '/images/products/bouquet-english-roses.webp', alt: 'A bouquet of soft pink roses and dried flowers in a woven basket' },
]
