import { ambientMoments, craftFeatures, giftSteps } from '../data.js'
import type { HomepageContent } from '../types/commerce.js'
import type { StoreProductCategory } from '../types/commerce.js'

export interface AdminSessionResponse {
  authenticated: boolean
  configured: boolean
  email?: string
}

export interface AdminProductChoice {
  id: string
  handle: string
  title: string
  image: { url: string; altText: string | null } | null
  status: 'draft' | 'published' | 'archived'
}

export interface AdminMediaChoice {
  id: string
  altText: string | null
  url: string | null
  fileStatus: string
  isBundled: boolean
}

export interface AdminProductVariant {
  id: string
  title: string
  sku: string | null
  pricePaise: number
  compareAtPaise: number | null
  stockQuantity: number
  reservedQuantity: number
  isActive: boolean
  options: Record<string, string>
}

export interface AdminProductImage {
  mediaId: string
  url: string
  altText: string | null
  width: number | null
  height: number | null
  position: number
}

export interface AdminProductDetails {
  id: string
  handle: string
  title: string
  category: StoreProductCategory
  subtitle: string
  badge: string | null
  description: string
  vendor: string
  status: 'draft' | 'published' | 'archived'
  mediaId: string | null
  imageUrl: string | null
  imageAlt: string | null
  images: AdminProductImage[]
  specs: { burnTime?: string; material?: string; scentNotes?: string }
  featured: boolean
  variants: AdminProductVariant[]
}

export interface AdminOrderItem {
  variantId: string | null
  title: string
  variantTitle: string
  sku: string | null
  quantity: number
  unitPrice: string
  lineTotal: string
  imageUrl: string | null
}

export interface AdminOrder {
  id: string
  orderNumber: string
  email: string
  phone: string
  currency: string
  subtotal: string
  shipping: string
  tax: string
  total: string
  paymentStatus: string
  refundStatus: string
  fulfillmentStatus: string
  address: Record<string, unknown> | null
  createdAt: string
  trackingNumber: string | null
  trackingUrl: string | null
  cancellationReason: string | null
  items: AdminOrderItem[]
  refunds: Array<{ id: string; amount: string; status: string; restockedAt: string | null }>
}

export type AdminOrderFulfillmentFilter = 'all' | 'unfulfilled' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | 'exception'
export type AdminOrderPaymentFilter = 'all' | 'pending' | 'failed' | 'paid' | 'partially_refunded' | 'refunded' | 'payment_exception' | 'paid_inventory_exception' | 'overpaid'
export type AdminOrderRefundFilter = 'all' | 'none' | 'processing' | 'failed' | 'partially_refunded' | 'refunded' | 'exception'
export type AdminOrderSort = 'newest' | 'oldest' | 'total_high' | 'total_low'

export interface AdminOrderListFilters {
  search: string
  fulfillment: AdminOrderFulfillmentFilter
  payment: AdminOrderPaymentFilter
  refund: AdminOrderRefundFilter
  sort: AdminOrderSort
}

export interface AdminStoreSettings {
  shipping: { enabled: boolean; flatRatePaise: number; freeShippingThresholdPaise: number | null; serviceRegions: string[]; allowedPostalCodes: string[] }
  tax: { inclusive: boolean; rateBasisPoints: number }
  contact: { email: string; phone: string; whatsapp: string }
  policies: { shipping: string; returns: string; privacy: string; terms: string }
}

export interface AdminPageInfo {
  hasNextPage: boolean
  endCursor: string | null
}

export const DEFAULT_HOMEPAGE_CONTENT: HomepageContent = {
  announcement: {
    enabled: true,
    text: 'Hand-Poured Scented Candles | Bespoke Everlasting Bouquets | Crafted with Love in India',
  },
  hero: {
    eyebrow: 'Handcrafted Scent & Floral Atelier',
    title: 'Artisanal Candles & Bespoke Bouquets.',
    body: 'Hand-poured botanical soy candles and everlasting preserved floral keepsakes. Individually handcrafted in our atelier to bring fragrance, warmth, and timeless beauty into every space.',
    primaryCtaLabel: 'Explore Collections',
    primaryCtaHref: '#offerings',
    secondaryCtaLabel: 'Bespoke Gifting →',
    secondaryCtaHref: '#gifting',
    image: null,
    mobileImage: null,
  },
  gifting: {
    eyebrow: 'The Gifting Atelier',
    title: 'Thoughtful Keepsakes & Bespoke Gifting',
    body: 'From birthday surprises and anniversary boxes to wedding favors and festive corporate hampers, each piece is packaged to delight.',
    ctaLabel: 'Explore Gifting Curations',
    ctaHref: '/gifting',
    secondaryCtaLabel: 'WhatsApp Bespoke Inquiry →',
    secondaryCtaHref: 'https://wa.me/919876543210?text=Hello%20Mausam%20Artwork,%20I%20would%20like%20to%20inquire%20about%20bespoke%20gifting',
    image: null,
    steps: giftSteps.map(({ title, description }) => ({ title, description })),
  },
  craftsmanship: {
    eyebrow: 'Our Standard',
    title: 'The Art of Clean Botanical Craft',
    body: 'Every piece is poured and arranged with mindfulness, using 100% natural wax, premium phthalate-free oils, and everlasting botanical blooms.',
    image: null,
    features: craftFeatures.map(({ title, description }) => ({ title, description })),
  },
  editorial: {
    eyebrow: 'Editorial',
    title: 'Ambient Moments',
    moments: ambientMoments.map(({ label, tag, productHandle }) => ({ label, tag, productHandle, image: null })),
  },
  featuredProductIds: [],
}

export function cloneHomepageContent(content: HomepageContent): HomepageContent {
  return structuredClone(content)
}
