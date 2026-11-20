export type StoreProductCategory = 'candles' | 'bouquets' | 'diffusers' | 'home-decor'

export interface StorefrontImage {
  id: string
  url: string
  altText: string | null
  width: number | null
  height: number | null
  srcSet: string
  position: number
  thumbnailUrl?: string
}

export interface StoreVariant {
  id: string
  title: string
  sku: string | null
  availableForSale: boolean
  availableQuantity: number
  price: { amount: string; currencyCode: 'INR' }
  selectedOptions: Array<{ name: string; value: string }>
}

export interface StoreProduct {
  id: string
  handle: string
  title: string
  category: StoreProductCategory | null
  subtitle: string
  badge: string | null
  description: string
  vendor: string
  availableForSale: boolean
  image: { id?: string; url: string; altText: string | null } | null
  images: StorefrontImage[]
  priceRange: {
    min: { amount: string; currencyCode: 'INR' }
    max: { amount: string; currencyCode: 'INR' }
  }
  variants: StoreVariant[]
  specs: { burnTime?: string; material?: string; scentNotes?: string }
}

export interface StorefrontMedia {
  id: string
  url: string
  altText: string | null
}

export interface HomepageContent {
  announcement: { enabled: boolean; text: string }
  hero: {
    eyebrow: string
    title: string
    body: string
    primaryCtaLabel: string
    primaryCtaHref: string
    secondaryCtaLabel: string
    secondaryCtaHref: string
    image: StorefrontMedia | null
    mobileImage: StorefrontMedia | null
  }
  gifting: {
    eyebrow: string
    title: string
    body: string
    ctaLabel: string
    ctaHref: string
    secondaryCtaLabel: string
    secondaryCtaHref: string
    image: StorefrontMedia | null
    steps: Array<{ title: string; description: string }>
  }
  craftsmanship: {
    eyebrow: string
    title: string
    body: string
    image: StorefrontMedia | null
    features: Array<{ title: string; description: string }>
  }
  editorial: {
    eyebrow: string
    title: string
    moments: Array<{ label: string; tag: string; image: StorefrontMedia | null; productHandle: string }>
  }
  featuredProductIds: string[]
}

export interface StorefrontStatus {
  mode: 'preview' | 'test' | 'live'
  setupRequired: boolean
}

export interface PublicStoreSettings {
  contact: { email: string; phone: string; whatsapp: string }
  policies: { shipping: string; returns: string; privacy: string; terms: string }
}

export interface StorefrontCartLine {
  id: string
  variantId: string
  quantity: number
  title: string
  variantTitle: string
  productHandle: string
  category: StoreProductCategory | null
  imageUrl: string | null
  unitPrice: { amount: string; currencyCode: 'INR' }
}

export interface StorefrontCart {
  id: string
  revision: number
  lines: StorefrontCartLine[]
  subtotal: { amount: string; currencyCode: 'INR' }
  total: { amount: string; currencyCode: 'INR' }
}

export type CartOperation =
  | { action: 'create' | 'read' }
  | { action: 'add'; cartId?: string; variantId: string; quantity: number }
  | { action: 'update'; cartId: string; lineId: string; quantity: number }
  | { action: 'remove'; cartId: string; lineId: string }
