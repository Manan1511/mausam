// Real, owner-supplied content for the homepage proof sections.
// Every list starts empty on purpose: a section renders only when it has real
// entries, so nothing on the site is invented. Fill these in with your own facts.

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

export interface MovementClip {
  title: string
  /** Poster photo under /public, e.g. '/images/movements/diwali.webp'. */
  poster: string
  /** Optional vertical video under /public, e.g. '/videos/diwali.mp4'. */
  video?: string
}

export const corporateReviews: CorporateReview[] = []

export const testimonials: Testimonial[] = []

/**
 * Clips for "Movements with Mausam". Stand-in photos until real vertical videos arrive: add
 * `video: '/videos/name.mp4'` to an entry (keeping its poster) and it plays in place. Empty the list to hide the section.
 */
export const movements: MovementClip[] = [
  { title: 'Floral candle creations', poster: '/images/products/candle-floating-petal.webp' },
  { title: 'Keepsake arrangements', poster: '/images/products/bouquet-keepsake-arrangement.webp' },
  { title: 'Everlasting bouquets', poster: '/images/products/bouquet-english-roses.webp' },
]

/** Optional workshop video shown beside the "Create Your Own Candle" text (path under /public). */
export const workshopVideo = null as { src: string; poster: string } | null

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
