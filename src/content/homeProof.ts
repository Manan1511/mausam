// Owner-supplied content for the homepage proof sections (metrics, brand collaborations, reviews, movements, workshop).
// A section renders only when its list has entries. Entries marked MOCK are stand-ins that must be
// replaced with real facts before the site is shown to customers.

export interface CorporateReview {
  brand: string
  /** Optional path under /public, e.g. '/images/clients/acme.webp'. */
  logo?: string
  quote: string
  /** Optional person and role, e.g. 'Priya S., Head of People'. */
  person?: string
}

export interface Testimonial {
  source: 'google' | 'customer' | 'corporate'
  author: string
  /** Brand name when source is 'corporate'. */
  brand?: string
  /** Whole stars, 1–5. */
  rating?: 1 | 2 | 3 | 4 | 5
  text: string
}

export interface BrandPartner {
  name: string
  /** Transparent logo under /public/images/brands/. */
  logo: string
}

export interface HomeMetric {
  value: number
  suffix?: string
  label: string
  text: string
}

export interface CollageImage {
  src: string
  alt: string
  /** Short caption on the workshop card. */
  label: string
}

export interface MovementClip {
  title: string
  /** Poster photo under /public, e.g. '/images/movements/diwali.webp'. */
  poster: string
  /** Optional vertical video under /public, e.g. '/videos/diwali.mp4'. */
  video?: string
}

export const corporateReviews: CorporateReview[] = []

/** MOCK reviews (4–5 stars, varied) while real ones are collected. Replace or empty before launch. */
export const testimonials: Testimonial[] = [
  { source: 'customer', author: 'Aanya S.', rating: 5, text: 'The floral candle was even prettier in person. It made our living room feel like a little festival.' },
  { source: 'customer', author: 'Rohan M.', rating: 4, text: 'Ordered a bouquet for my wife’s birthday. It arrived beautifully packed and the roses look so real.' },
  { source: 'customer', author: 'Meera D.', rating: 5, text: 'Such delicate work. I have already placed a second order for gifts.' },
  { source: 'customer', author: 'Karan P.', rating: 4, text: 'Lovely scents and a really thoughtful presentation. Delivery took a day longer than I hoped.' },
  { source: 'customer', author: 'Nisha T.', rating: 5, text: 'Everyone asked where I got the candle from. It is a keepsake I did not want to burn.' },
  { source: 'customer', author: 'Vivek J.', rating: 4, text: 'Good quality and the colours match the photos exactly. Would happily order again.' },
]

/** Brands Mausam has worked with. Logos are processed from the supplied photos. */
export const brandPartners: BrandPartner[] = [
  { name: 'Eden Allied Services', logo: '/images/brands/eden-allied-services.webp' },
  { name: 'Rajhans', logo: '/images/brands/rajhans.webp' },
  { name: 'Shipra', logo: '/images/brands/shipra.webp' },
  { name: 'HK', logo: '/images/brands/hk.webp' },
  { name: 'Tyaani Jewellery', logo: '/images/brands/tyaani-jewellery.webp' },
]

/** Numbers shown above the brand collaborations. Update them as the business grows. */
export const homeMetrics: HomeMetric[] = [
  { value: 100, suffix: '+', label: 'Designs', text: 'Candles, bouquets, diffusers and keepsakes, each one made by hand.' },
  { value: 100, suffix: '+', label: 'Workshops done', text: 'Candle-making sessions hosted by the atelier.' },
  { value: 500, suffix: '+', label: 'Satisfied participants', text: 'Guests who have made their own candles with us.' },
  { value: brandPartners.length, suffix: '+', label: 'Brand collaborations', text: 'Brands that have partnered with Mausam Artwork.' },
]

/**
 * Clips for "Movements with Mausam". Stand-in photos until real vertical videos arrive: add
 * `video: '/videos/name.mp4'` to an entry (keeping its poster) and it plays in place. Empty the list to hide the section.
 */
export const movements: MovementClip[] = [
  { title: 'Floral candle creations', poster: '/images/products/candle-floating-petal.webp' },
  { title: 'Keepsake arrangements', poster: '/images/products/bouquet-keepsake-arrangement.webp' },
  { title: 'Everlasting bouquets', poster: '/images/products/bouquet-english-roses.webp' },
]

// Photos from Mausam's own candle workshops, kept in public/images/workshops/. The first five become the
// stacked workshop cards (the last one listed lands on top).
export const workshopCollage: CollageImage[] = [
  { src: '/images/workshops/table-overhead.webp', alt: 'Guests at a long table making candles together, seen from above', label: 'Hands-on Sessions' },
  { src: '/images/workshops/design-your-own.webp', alt: 'A "Come design your own candle" sign beside finished candles', label: 'Design Your Own' },
  { src: '/images/workshops/pouring.webp', alt: 'A guest decorating a candle at the workshop table', label: 'Pour & Decorate' },
  { src: '/images/workshops/crafting.webp', alt: 'A guest shaping candle flowers at the workshop table', label: 'Made by Hand' },
  { src: '/images/workshops/guests-with-candles.webp', alt: 'Two guests holding the candles they made', label: 'Made by You' },
]

export interface Experience {
  title: string
  text: string
  image: string
  alt: string
  cta: string
  href: string
}

/** The two ways to make candles with Mausam, shown under their own headings. Wording is a stand-in: replace with the real details. */
export const experiences: Experience[] = [
  {
    title: 'Live Stations',
    text: 'Live candle-making at stores and events. Guests design and decorate their own candle on the spot.',
    image: '/images/workshops/live-station.webp',
    alt: 'A "Come design your own candle" sign beside finished candles at a live station',
    cta: 'Enquire about a station',
    href: '/workshops',
  },
  {
    title: 'Workshops',
    text: 'Sit down with a small group and make candles together, guided by the atelier.',
    image: '/images/workshops/group.webp',
    alt: 'A group of guests holding the candles they made at a Mausam workshop',
    cta: 'Book a workshop',
    href: '/workshops',
  },
]
