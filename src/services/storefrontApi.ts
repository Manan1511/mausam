import type {
  CartOperation,
  HomepageContent,
  PublicStoreSettings,
  StoreProduct,
  StorefrontImage,
  StorefrontCart,
  StorefrontStatus,
} from '../types/commerce'
import { validateHomepageContent } from './homepageContentValidation'

export class StorefrontApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'StorefrontApiError'
    this.status = status
  }
}

const CATALOG_CACHE_KEY = 'mausam.storefront.catalog.v1'
const CATALOG_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseStorefrontImage(value: unknown): StorefrontImage {
  if (!object(value) || typeof value.id !== 'string' || typeof value.url !== 'string' ||
    !(value.altText === null || typeof value.altText === 'string') ||
    !(value.width === null || Number.isSafeInteger(value.width) && Number(value.width) > 0) ||
    !(value.height === null || Number.isSafeInteger(value.height) && Number(value.height) > 0) ||
    typeof value.srcSet !== 'string' || !Number.isSafeInteger(value.position) || Number(value.position) < 0 ||
    (value.thumbnailUrl !== undefined && typeof value.thumbnailUrl !== 'string')) {
    throw new StorefrontApiError('The product image gallery response was invalid.', 502)
  }
  return value as unknown as StorefrontImage
}

export function parseStorefrontProduct(value: unknown): StoreProduct {
  if (!object(value) || typeof value.id !== 'string' || typeof value.handle !== 'string' ||
    typeof value.title !== 'string' ||
    !(value.category === null || value.category === 'candles' || value.category === 'bouquets' ||
      value.category === 'diffusers' || value.category === 'home-decor') ||
    !Array.isArray(value.images)) {
    throw new StorefrontApiError('The product catalog response was invalid.', 502)
  }
  const images = value.images.map(parseStorefrontImage)
  if (images.some((image, index) => image.position !== index)) {
    throw new StorefrontApiError('The product image gallery order was invalid.', 502)
  }
  if (value.image !== null && (!object(value.image) || typeof value.image.url !== 'string' ||
    !(value.image.altText === null || typeof value.image.altText === 'string'))) {
    throw new StorefrontApiError('The product cover image response was invalid.', 502)
  }
  if (images.length > 0 && object(value.image) && images[0]?.url !== value.image.url) {
    throw new StorefrontApiError('The product cover does not match its gallery.', 502)
  }
  return { ...value, images } as StoreProduct
}

export function getCachedCatalog(): StoreProduct[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(CATALOG_CACHE_KEY)
    if (!raw) return []
    const cached: unknown = JSON.parse(raw)
    const now = Date.now()
    if (!object(cached) || cached.version !== 1 || typeof cached.savedAt !== 'number' ||
      !Number.isSafeInteger(cached.savedAt) || cached.savedAt > now || now - cached.savedAt > CATALOG_CACHE_MAX_AGE_MS ||
      !Array.isArray(cached.products) || cached.products.length > 300) {
      window.localStorage.removeItem(CATALOG_CACHE_KEY)
      return []
    }
    return cached.products.map(parseStorefrontProduct)
  } catch {
    try { window.localStorage.removeItem(CATALOG_CACHE_KEY) } catch { /* Storage may be unavailable. */ }
    return []
  }
}

function cacheCatalog(products: StoreProduct[]): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify({
      version: 1,
      savedAt: Date.now(),
      products,
    }))
  } catch {
    // The network response remains authoritative if browser storage is full or unavailable.
  }
}

let csrfToken: string | null = null
let csrfRequest: Promise<string> | null = null
let publicSettingsRequest: Promise<PublicStoreSettings> | null = null
let publicContactRequest: Promise<PublicStoreSettings['contact']> | null = null
let publicContactCache: { value: PublicStoreSettings['contact']; expiresAt: number } | null = null

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('accept', 'application/json')
  if (init.body) headers.set('content-type', 'application/json')
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
    })
  } catch {
    throw new StorefrontApiError('The storefront service is unavailable.', 0)
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new StorefrontApiError('The storefront service returned an invalid response.', response.status)
  }
  if (!response.ok) {
    const message = typeof payload === 'object' && payload !== null && 'error' in payload &&
      typeof payload.error === 'string'
      ? payload.error
      : 'The storefront request could not be completed.'
    throw new StorefrontApiError(message, response.status)
  }
  return payload as T
}

async function getCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken
  if (!csrfRequest) {
    csrfRequest = request<{ csrfToken: string }>('/api/auth/csrf')
      .then((result) => {
        if (typeof result.csrfToken !== 'string' || !result.csrfToken) {
          throw new StorefrontApiError('The security token response was invalid.', 502)
        }
        csrfToken = result.csrfToken
        return csrfToken
      })
      .finally(() => { csrfRequest = null })
  }
  return csrfRequest
}

export interface StorefrontApi {
  getStatus(): Promise<StorefrontStatus>
  getCatalog(handle?: string, featuredOnly?: boolean): Promise<StoreProduct[]>
  getShopPage(options: { category: string; search: string; sort: string; page: number }): Promise<{ products: StoreProduct[]; counts: Record<string, number>; hasNextPage: boolean }>
  getHomepageContent(): Promise<HomepageContent | null>
  getPublicSettings(): Promise<PublicStoreSettings>
  getPublicContact(): Promise<PublicStoreSettings['contact']>
  mutateCart(operation: CartOperation): Promise<StorefrontCart>
}

export const storefrontApi: StorefrontApi = {
  getStatus: () => request<StorefrontStatus>('/api/storefront/status'),
  getCatalog: async (handle, featuredOnly) => {
    const products: StoreProduct[] = []
    let after: string | null = null
    let pageCount = 0
    while (true) {
      const params = new URLSearchParams()
      if (after) params.set('after', after)
      if (handle) params.set('handle', handle)
      if (featuredOnly) params.set('featured', '1')
      const query = params.size ? `?${params.toString()}` : ''
      const result = await request<{
        products: unknown[]
        pageInfo: { hasNextPage: boolean; endCursor: string | null }
      }>(
        `/api/storefront/catalog${query}`,
      )
      if (!Array.isArray(result.products) || !result.pageInfo || typeof result.pageInfo.hasNextPage !== 'boolean') {
        throw new StorefrontApiError('The product catalog response was invalid.', 502)
      }
      products.push(...result.products.map(parseStorefrontProduct))
      if (!result.pageInfo.hasNextPage) {
        if (!handle && !featuredOnly) cacheCatalog(products)
        return products
      }
      if (typeof result.pageInfo.endCursor !== 'string' || !result.pageInfo.endCursor || pageCount >= 99) {
        throw new StorefrontApiError('The product catalog could not be fully loaded.', 502)
      }
      after = result.pageInfo.endCursor
      pageCount += 1
    }
  },
  getShopPage: async (options) => {
    const params = new URLSearchParams({ ...options, page: String(options.page) })
    const result = await request<{ products: unknown[]; counts: Record<string, number>; hasNextPage: boolean }>(`/api/storefront/shop?${params}`)
    if (!Array.isArray(result.products) || !object(result.counts) || typeof result.hasNextPage !== 'boolean' || !['all', 'candles', 'bouquets', 'diffusers', 'home-decor'].every((key) => Number.isSafeInteger(result.counts[key]) && result.counts[key] >= 0)) throw new StorefrontApiError('The product catalog response was invalid.', 502)
    return { products: result.products.map(parseStorefrontProduct), counts: result.counts, hasNextPage: result.hasNextPage }
  },
  getHomepageContent: async () => {
    const result = await request<{ content: unknown }>('/api/storefront/homepage')
    try {
      return validateHomepageContent(result.content)
    } catch {
      throw new StorefrontApiError('The storefront service returned invalid homepage content.', 502)
    }
  },
  getPublicContact: () => {
    if (publicContactCache && publicContactCache.expiresAt > Date.now()) return Promise.resolve(publicContactCache.value)
    if (publicContactRequest) return publicContactRequest
    publicContactRequest = request<{ contact: unknown }>('/api/storefront/contact').then(({ contact }) => {
      if (!object(contact) || !['email', 'phone', 'whatsapp'].every((key) => typeof contact[key] === 'string')) {
        throw new StorefrontApiError('The store contact response was invalid.', 502)
      }
      const value = { email: contact.email as string, phone: contact.phone as string, whatsapp: contact.whatsapp as string }
      publicContactCache = { value, expiresAt: Date.now() + 30_000 }
      return value
    }).finally(() => { publicContactRequest = null })
    return publicContactRequest
  },
  getPublicSettings: () => {
    if (publicSettingsRequest) return publicSettingsRequest
    publicSettingsRequest = (async () => {
    const result = await request<{ settings: unknown }>('/api/storefront/settings')
    if (typeof result.settings !== 'object' || result.settings === null || Array.isArray(result.settings)) {
      throw new StorefrontApiError('The store settings response was invalid.', 502)
    }
    const settings = result.settings as Record<string, unknown>
    const contact = settings.contact
    const policies = settings.policies
    if (typeof contact !== 'object' || contact === null || Array.isArray(contact) ||
      typeof policies !== 'object' || policies === null || Array.isArray(policies)) {
      throw new StorefrontApiError('The store settings response was invalid.', 502)
    }
    const contactFields = contact as Record<string, unknown>
    const policyFields = policies as Record<string, unknown>
    if (!['email', 'phone', 'whatsapp'].every((key) => typeof contactFields[key] === 'string') ||
      !['shipping', 'returns', 'privacy', 'terms'].every((key) => typeof policyFields[key] === 'string')) {
      throw new StorefrontApiError('The store settings response was invalid.', 502)
    }
    return {
      contact: { email: contactFields.email as string, phone: contactFields.phone as string, whatsapp: contactFields.whatsapp as string },
      policies: {
        shipping: policyFields.shipping as string,
        returns: policyFields.returns as string,
        privacy: policyFields.privacy as string,
        terms: policyFields.terms as string,
      },
    }
    })().finally(() => { publicSettingsRequest = null })
    return publicSettingsRequest
  },
  mutateCart: async (operation) => {
    const token = await getCsrfToken()
    try {
      return (await request<{ cart: StorefrontCart }>('/api/storefront/cart', {
        method: 'POST',
        headers: { 'x-csrf-token': token },
        body: JSON.stringify(operation),
      })).cart
    } catch (error) {
      if (error instanceof StorefrontApiError && error.status === 403) csrfToken = null
      throw error
    }
  },
}
