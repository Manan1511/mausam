import type { StoreProductCategory, StorefrontImage } from '../types/commerce.js'

export type ShopCategory = 'all' | StoreProductCategory

const VALID_CATEGORIES = new Set<StoreProductCategory>(['candles', 'bouquets', 'diffusers', 'home-decor'])
const SAFE_IMAGE_URL = /^\/(?:images|uploads)\/[A-Za-z\d._~!$&'()*+,;=:@%/-]+$/
const SAFE_SRCSET_ENTRY = /^(\/(?:images|uploads)\/[A-Za-z\d._~!$&'()*+,;=:@%/-]+) ([1-9]\d*)w$/

export function parseShopCategoryHash(hash: string): ShopCategory {
  const match = /^#shop(?:\/([a-z-]+))?(?:\?.*)?$/i.exec(hash.trim())
  const category = match?.[1]?.toLowerCase()
  return category && VALID_CATEGORIES.has(category as StoreProductCategory)
    ? category as StoreProductCategory
    : 'all'
}

export function parseShopSearchHash(hash: string): string {
  const query = hash.trim().match(/[?&]search=([^&]*)/i)?.[1]
  if (!query) return ''
  try {
    return decodeURIComponent(query).trim().replace(/\s+/g, ' ').slice(0, 100)
  } catch {
    return ''
  }
}

export function shopCategoryHash(category: ShopCategory): string {
  return category === 'all' ? '#shop' : `#shop/${category}`
}

export function shopSearchHash(category: ShopCategory, value: string): string {
  const query = value.trim().replace(/\s+/g, ' ').slice(0, 100)
  if (!query) return shopCategoryHash(category)
  const route = shopCategoryHash(category)
  return `${route}?search=${encodeURIComponent(query)}`
}

export function productPagePath(handle: string): string {
  return `/products/${encodeURIComponent(handle)}`
}

export function stepProductGalleryIndex(current: number, imageCount: number, direction: 'previous' | 'next'): number {
  if (!Number.isSafeInteger(imageCount) || imageCount <= 1 || !Number.isSafeInteger(current)) return 0
  const normalizedCurrent = ((current % imageCount) + imageCount) % imageCount
  return (normalizedCurrent + (direction === 'next' ? 1 : -1) + imageCount) % imageCount
}

export function getProductGallery(
  images: readonly StorefrontImage[] | null | undefined,
  fallback: { id?: string; url: string; altText: string | null } | null,
): StorefrontImage[] {
  if (images?.length) return images.map((image) => ({ ...image }))
  if (!fallback || !SAFE_IMAGE_URL.test(fallback.url) || fallback.url.includes('\\') ||
    fallback.url.split('/').some((part) => part === '.' || part === '..')) return []
  return [{
    id: fallback.id || `legacy:${fallback.url}`,
    url: fallback.url,
    altText: fallback.altText,
    width: null,
    height: null,
    srcSet: '',
    position: 0,
  }]
}

export interface ResponsiveImageAttributes {
  src: string
  srcSet?: string
  sizes?: string
  width?: number
  height?: number
}

function isSafeSrcSet(value: string): boolean {
  if (!value) return false
  const entries = value.split(',').map((entry) => entry.trim())
  if (entries.length > 8) return false
  let previousWidth = 0
  for (const entry of entries) {
    const match = SAFE_SRCSET_ENTRY.exec(entry)
    if (!match || match[1]?.includes('\\') || match[1]?.split('/').some((part) => part === '.' || part === '..')) return false
    const width = Number(match[2])
    if (!Number.isSafeInteger(width) || width <= previousWidth) return false
    previousWidth = width
  }
  return true
}

export function responsiveImageAttributes(image: StorefrontImage, sizes: string): ResponsiveImageAttributes {
  const attributes: ResponsiveImageAttributes = { src: image.url }
  if (isSafeSrcSet(image.srcSet)) {
    attributes.srcSet = image.srcSet
    attributes.sizes = sizes
  }
  if (Number.isSafeInteger(image.width) && Number(image.width) > 0) attributes.width = Number(image.width)
  if (Number.isSafeInteger(image.height) && Number(image.height) > 0) attributes.height = Number(image.height)
  return attributes
}
