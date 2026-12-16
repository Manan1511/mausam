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
  /** Stars out of 5; halves allowed (4.5). */
  rating: number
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

/** MOCK ratings (4–5 stars, varied) until the brands confirm their own. Logos are processed from the supplied photos. */
export const brandPartners: BrandPartner[] = [
  { name: 'Eden Allied Services', logo: '/images/brands/eden-allied-services.webp', rating: 4.5 },
  { name: 'Rajhans', logo: '/images/brands/rajhans.webp', rating: 5 },
  { name: 'Shipra', logo: '/images/brands/shipra.webp', rating: 4 },
  { name: 'HK', logo: '/images/brands/hk.webp', rating: 4.5 },
  { name: 'Tyaani Jewellery', logo: '/images/brands/tyaani-jewellery.webp', rating: 5 },
]

/** Numbers shown above the brand collaborations. Update them as the business grows. */
export const homeMetrics: HomeMetric[] = [
  { value: 40, suffix: '+', label: 'Handcrafted creations', text: 'Candles, bouquets, diffusers and keepsakes, each one made by hand.' },
  { value: brandPartners.length, suffix: '+', label: 'Brand collaborations', text: 'Brands that have partnered with Mausam Artwork.' },
  { value: 4, label: 'Collections', text: 'Candles, bouquets, diffusers and home décor.' },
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

// Stand-in photos until the real workshop photos arrive: put them in
// public/images/workshops/ and list them here (the first five become the stacked workshop cards).
export const workshopCollage: CollageImage[] = [
  { src: '/images/products/hero-lifestyle.webp', alt: 'Candles and floral keepsakes styled on a mirrored tray', label: 'Styled Keepsakes' },
  { src: '/images/products/candle-floating-petal.webp', alt: 'A botanical candle held in a glass vessel', label: 'Botanical Candles' },
  { src: '/images/products/bouquet-keepsake-arrangement.webp', alt: 'A preserved rose keepsake arrangement with pearls', label: 'Keepsake Roses' },
  { src: '/images/products/candle-lotus-urli.webp', alt: 'A pink lotus candle in a scalloped vessel', label: 'Lotus Urli' },
  { src: '/images/products/bouquet-english-roses.webp', alt: 'A bouquet of soft pink roses and dried flowers in a woven basket', label: 'Rose Bouquets' },
]
