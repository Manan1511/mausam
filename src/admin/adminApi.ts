import type { HomepageContent } from '../types/commerce'
import { validateHomepageContent } from '../services/homepageContentValidation'
import type {
  AdminMediaChoice,
  AdminPageInfo,
  AdminProductChoice,
  AdminProductDetails,
  AdminProductImage,
  AdminOrder,
  AdminOrderListFilters,
  AdminStoreSettings,
  AdminSessionResponse,
} from './adminTypes'

export class AdminApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'AdminApiError'
    this.status = status
  }
}

export interface CatalogueImportProduct {
  sourceKey: string
  title: string
  variantCount: number
  imagePaths: string[]
}

export interface CatalogueImportDisabledInfo {
  disabled: true
  mode: 'live'
  reason: string
}

export interface CatalogueImportAvailableInfo {
  disabled: false
  started: boolean
  mode: 'preview' | 'test'
  databaseName: string
  targetFingerprint: string
  totalProducts: number
  totalVariants: number
  totalImages: number
  stagedImagePaths: string[]
  dryRunSourceKeys: string[]
  appliedSourceKeys: string[]
  sourceCleaned: boolean
  products: CatalogueImportProduct[]
  images: Array<{ relativePath: string }>
}

export type CatalogueImportInfo = CatalogueImportDisabledInfo | CatalogueImportAvailableInfo

export interface CatalogueImportReport {
  dryRun: boolean
  databaseVerified: boolean
  plannedProducts: number
  plannedVariants: number
  importedProducts: number
  importedVariants: number
  importedImages: number
  skippedProducts: number
  conflictProducts: number
  failedProducts: number
  recoveredProducts: number
  repairedFiles: number
  missingStorageKeys: string[]
  unresolvedStorageKeys: string[]
  issues: Array<{ sourceKey: string; code: string; message: string }>
}

interface ApiRequestInit extends RequestInit {
  skipCsrf?: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.codePointAt(0) ?? 0
    return code <= 31 || code === 127
  })
}

function isSafeMediaUrl(value: unknown): value is string {
  if (typeof value !== 'string' || hasControlCharacters(value) || value.includes('\\')) return false
  if (/^\/(?:images|uploads)\/[A-Za-z\d._~!$&'()*+,;=:@%/-]+$/.test(value)) {
    return !value.split('/').some((part) => part === '.' || part === '..')
  }

  const match = /^https:\/\/([^/?#]+)(\/[^?#]*)$/.exec(value)
  if (!match) return false
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  const authority = match[1] ?? ''
  const rawPathname = match[2] ?? ''
  if (authority !== url.hostname || url.protocol !== 'https:' || url.username || url.password || url.port ||
    url.search || url.hash || !/^[a-z0-9][a-z0-9-]*\.supabase\.(?:co|com)$/i.test(url.hostname) ||
    !rawPathname.startsWith('/storage/v1/object/public/')) return false

  const segments = rawPathname.slice('/storage/v1/object/public/'.length).split('/')
  if (segments.length < 2 || segments.some((segment) => !segment || /%(?:2f|5c)/i.test(segment))) return false
  try {
    const decoded = segments.map((segment) => decodeURIComponent(segment))
    const bucket = decoded[0] ?? ''
    return /^[a-z0-9][a-z0-9._-]{1,62}$/i.test(bucket) && decoded.every((segment) =>
      segment !== '.' && segment !== '..' && !segment.includes('/') && !segment.includes('\\') && !hasControlCharacters(segment))
  } catch {
    return false
  }
}

function parsePageInfo(value: unknown): AdminPageInfo {
  if (!isRecord(value) || typeof value.hasNextPage !== 'boolean' ||
    !(value.endCursor === null || (typeof value.endCursor === 'string' && value.endCursor.length <= 512 && !hasControlCharacters(value.endCursor))) ||
    (value.hasNextPage && (typeof value.endCursor !== 'string' || !value.endCursor))) {
    throw new AdminApiError('The admin pagination data is invalid.', 502)
  }
  return { hasNextPage: value.hasNextPage, endCursor: value.endCursor }
}

function parseCatalogueImportInfo(value: unknown): CatalogueImportInfo {
  if (isRecord(value) && value.disabled === true && value.mode === 'live' &&
    typeof value.reason === 'string' && value.reason.trim().length > 0 && value.reason.length <= 300) {
    return { disabled: true, mode: 'live', reason: value.reason }
  }
  const validKeyList = (items: unknown): items is string[] => Array.isArray(items) && items.length <= 100 &&
    items.every((item) => typeof item === 'string' && item.length > 0 && item.length <= 191)
  const validPathList = (items: unknown): items is string[] => Array.isArray(items) && items.length <= 200 &&
    items.every((item) => typeof item === 'string' && item.length <= 1000 && !item.includes('\\') &&
      !item.startsWith('/') && !item.split('/').some((part) => !part || part === '.' || part === '..'))
  if (!isRecord(value) || value.disabled !== false || typeof value.started !== 'boolean' || !['preview', 'test'].includes(String(value.mode)) ||
    typeof value.databaseName !== 'string' || !value.databaseName ||
    typeof value.targetFingerprint !== 'string' || !/^[a-f\d]{64}$/i.test(value.targetFingerprint) ||
    !Number.isSafeInteger(value.totalProducts) || !Number.isSafeInteger(value.totalVariants) || !Number.isSafeInteger(value.totalImages) ||
    !validPathList(value.stagedImagePaths) || !validKeyList(value.dryRunSourceKeys) || !validKeyList(value.appliedSourceKeys) ||
    typeof value.sourceCleaned !== 'boolean' || !Array.isArray(value.products) || value.products.length > 100 ||
    !Array.isArray(value.images) || value.images.length > 200) {
    throw new AdminApiError('The catalogue import status is invalid.', 502)
  }
  const products = value.products.map((product) => {
    if (!isRecord(product) || typeof product.sourceKey !== 'string' || !product.sourceKey.trim() ||
      typeof product.title !== 'string' || !product.title.trim() || !Number.isSafeInteger(product.variantCount) ||
      !validPathList(product.imagePaths)) throw new AdminApiError('The catalogue product manifest is invalid.', 502)
    return {
      sourceKey: product.sourceKey,
      title: product.title,
      variantCount: Number(product.variantCount),
      imagePaths: product.imagePaths,
    }
  })
  const images = value.images.map((image) => {
    if (!isRecord(image) || !validPathList([image.relativePath])) throw new AdminApiError('The catalogue image manifest is invalid.', 502)
    return { relativePath: image.relativePath as string }
  })
  return {
    disabled: false,
    started: value.started,
    mode: value.mode as CatalogueImportAvailableInfo['mode'],
    databaseName: value.databaseName,
    targetFingerprint: value.targetFingerprint,
    totalProducts: Number(value.totalProducts),
    totalVariants: Number(value.totalVariants),
    totalImages: Number(value.totalImages),
    stagedImagePaths: value.stagedImagePaths,
    dryRunSourceKeys: value.dryRunSourceKeys,
    appliedSourceKeys: value.appliedSourceKeys,
    sourceCleaned: value.sourceCleaned,
    products,
    images,
  }
}

function parseCatalogueImportReport(value: unknown): CatalogueImportReport {
  const countFields = [
    'plannedProducts', 'plannedVariants', 'importedProducts', 'importedVariants', 'importedImages', 'skippedProducts',
    'conflictProducts', 'failedProducts', 'recoveredProducts', 'repairedFiles',
  ] as const
  if (!isRecord(value) || typeof value.dryRun !== 'boolean' || typeof value.databaseVerified !== 'boolean' ||
    countFields.some((field) => !Number.isSafeInteger(value[field]) || Number(value[field]) < 0) ||
    !Array.isArray(value.missingStorageKeys) || !value.missingStorageKeys.every((key) => typeof key === 'string') ||
    !Array.isArray(value.unresolvedStorageKeys) || !value.unresolvedStorageKeys.every((key) => typeof key === 'string') ||
    !Array.isArray(value.issues) || !value.issues.every((issue) => isRecord(issue) && typeof issue.sourceKey === 'string' &&
      typeof issue.code === 'string' && typeof issue.message === 'string')) {
    throw new AdminApiError('The catalogue import report is invalid.', 502)
  }
  return {
    dryRun: value.dryRun,
    databaseVerified: value.databaseVerified,
    plannedProducts: Number(value.plannedProducts),
    plannedVariants: Number(value.plannedVariants),
    importedProducts: Number(value.importedProducts),
    importedVariants: Number(value.importedVariants),
    importedImages: Number(value.importedImages),
    skippedProducts: Number(value.skippedProducts),
    conflictProducts: Number(value.conflictProducts),
    failedProducts: Number(value.failedProducts),
    recoveredProducts: Number(value.recoveredProducts),
    repairedFiles: Number(value.repairedFiles),
    missingStorageKeys: value.missingStorageKeys as string[],
    unresolvedStorageKeys: value.unresolvedStorageKeys as string[],
    issues: value.issues as CatalogueImportReport['issues'],
  }
}

function parseImageChoice(value: unknown): AdminProductChoice['image'] {
  if (value === null) return null
  if (!isRecord(value) || !isSafeMediaUrl(value.url) ||
    !(value.altText === null || typeof value.altText === 'string')) {
    throw new AdminApiError('The product image data is invalid.', 502)
  }
  return { url: value.url, altText: value.altText }
}

function parseProductChoice(value: unknown): AdminProductChoice {
  if (!isRecord(value) || typeof value.id !== 'string' ||
    !/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value.id) ||
    typeof value.handle !== 'string' || !value.handle.trim() ||
    typeof value.title !== 'string' || !value.title.trim() ||
    (value.status !== 'draft' && value.status !== 'published' && value.status !== 'archived')) {
    throw new AdminApiError('The product data is invalid.', 502)
  }
  return { id: value.id, handle: value.handle, title: value.title, image: parseImageChoice(value.image), status: value.status }
}

function parseMediaChoice(value: unknown): AdminMediaChoice {
  if (!isRecord(value) || typeof value.id !== 'string' ||
    !/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value.id) ||
    !(value.altText === null || typeof value.altText === 'string') ||
    !(value.url === null || isSafeMediaUrl(value.url)) ||
    typeof value.fileStatus !== 'string' || !value.fileStatus.trim() || typeof value.isBundled !== 'boolean') {
    throw new AdminApiError('The media file data is invalid.', 502)
  }
  return { id: value.id, altText: value.altText, url: value.url, fileStatus: value.fileStatus, isBundled: value.isBundled }
}

async function rawRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('accept', 'application/json')
  if (init.body && !(init.body instanceof FormData) && !headers.has('content-type')) {
    headers.set('content-type', 'application/json')
  }
  let response: Response
  try {
    response = await fetch(path, { ...init, headers, credentials: 'same-origin', cache: 'no-store' })
  } catch {
    throw new AdminApiError('The admin service could not be reached. Please try again.', 0)
  }
  if (response.status === 204 && response.ok) return undefined as T
  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new AdminApiError('The admin service returned an invalid response.', response.status)
  }
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === 'string'
      ? payload.error
      : 'The admin request could not be completed.'
    throw new AdminApiError(message, response.status)
  }
  return payload as T
}

const UUID_PATTERN = /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i
const STORE_CATEGORIES = new Set(['candles', 'bouquets', 'diffusers', 'home-decor'])

function parseAdminProductImage(value: unknown, position: number): AdminProductImage {
  if (!isRecord(value) || typeof value.mediaId !== 'string' || !UUID_PATTERN.test(value.mediaId) ||
    !isSafeMediaUrl(value.url) || !(value.altText === null || typeof value.altText === 'string') ||
    !(value.width === null || (Number.isSafeInteger(value.width) && Number(value.width) > 0)) ||
    !(value.height === null || (Number.isSafeInteger(value.height) && Number(value.height) > 0)) ||
    value.position !== position) {
    throw new AdminApiError('The product gallery data is invalid.', 502)
  }
  return {
    mediaId: value.mediaId,
    url: value.url,
    altText: value.altText,
    width: value.width as number | null,
    height: value.height as number | null,
    position,
  }
}

export function parseManagedProduct(value: unknown): AdminProductDetails {
  if (!isRecord(value) || typeof value.id !== 'string' || !UUID_PATTERN.test(value.id) ||
    typeof value.handle !== 'string' || !value.handle.trim() ||
    typeof value.title !== 'string' || !value.title.trim() ||
    typeof value.category !== 'string' || !STORE_CATEGORIES.has(value.category) ||
    typeof value.status !== 'string' || !['draft', 'published', 'archived'].includes(value.status) ||
    typeof value.subtitle !== 'string' || !(value.badge === null || typeof value.badge === 'string') ||
    typeof value.description !== 'string' || typeof value.vendor !== 'string' ||
    !(value.mediaId === null || (typeof value.mediaId === 'string' && UUID_PATTERN.test(value.mediaId))) ||
    !(value.imageUrl === null || isSafeMediaUrl(value.imageUrl)) ||
    !(value.imageAlt === null || typeof value.imageAlt === 'string') ||
    typeof value.featured !== 'boolean' || !isRecord(value.specs) || !Array.isArray(value.variants) ||
    value.variants.length < 1 || value.variants.length > 20) {
    throw new AdminApiError('The product details are invalid.', 502)
  }
  const rawImages = value.images === undefined
    ? (value.mediaId && value.imageUrl ? [{ mediaId: value.mediaId, url: value.imageUrl, altText: value.imageAlt, width: null, height: null, position: 0 }] : [])
    : value.images
  if (!Array.isArray(rawImages) || rawImages.length > 40) {
    throw new AdminApiError('The product gallery data is invalid.', 502)
  }
  const images = rawImages.map(parseAdminProductImage)
  if ((value.mediaId === null) !== (value.imageUrl === null) ||
    (images.length === 0 && value.mediaId !== null) ||
    new Set(images.map((image) => image.mediaId)).size !== images.length ||
    (images.length > 0 && (images[0]?.mediaId !== value.mediaId || images[0]?.url !== value.imageUrl))) {
    throw new AdminApiError('The product gallery is not aligned with its cover image.', 502)
  }
  const variants = value.variants.map((variant) => {
    if (!isRecord(variant) || typeof variant.id !== 'string' || !UUID_PATTERN.test(variant.id) ||
      typeof variant.title !== 'string' ||
      !(variant.sku === null || typeof variant.sku === 'string') ||
      !Number.isSafeInteger(variant.pricePaise) || Number(variant.pricePaise) < 0 ||
      !(variant.compareAtPaise === null || (Number.isSafeInteger(variant.compareAtPaise) && Number(variant.compareAtPaise) >= 0)) ||
      !Number.isSafeInteger(variant.stockQuantity) || Number(variant.stockQuantity) < 0 ||
      !Number.isSafeInteger(variant.reservedQuantity) || Number(variant.reservedQuantity) < 0 ||
      typeof variant.isActive !== 'boolean' || !isRecord(variant.options)) {
      throw new AdminApiError('The product variant data is invalid.', 502)
    }
    return variant
  })
  if (Object.values(value.specs).some((spec) => typeof spec !== 'string')) {
    throw new AdminApiError('The product specifications are invalid.', 502)
  }
  return { ...value, images, variants } as unknown as AdminProductDetails
}

function parseOrder(value: unknown): AdminOrder {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.orderNumber !== 'string' ||
    typeof value.email !== 'string' || typeof value.phone !== 'string' || typeof value.currency !== 'string' ||
    typeof value.total !== 'string' || typeof value.paymentStatus !== 'string' ||
    typeof value.refundStatus !== 'string' || typeof value.fulfillmentStatus !== 'string' || typeof value.createdAt !== 'string' ||
    !Array.isArray(value.items) || !Array.isArray(value.refunds)) {
    throw new AdminApiError('The order data is invalid.', 502)
  }
  return value as unknown as AdminOrder
}

let csrfToken: string | null = null
let csrfRequest: Promise<string> | null = null

async function getCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken
  if (!csrfRequest) {
    csrfRequest = rawRequest<{ csrfToken: string }>('/api/auth/csrf')
      .then((result) => {
        if (typeof result.csrfToken !== 'string' || !result.csrfToken) {
          throw new AdminApiError('The admin security token response was invalid.', 502)
        }
        csrfToken = result.csrfToken
        return csrfToken
      })
      .finally(() => { csrfRequest = null })
  }
  return csrfRequest
}

async function request<T>(path: string, init: ApiRequestInit = {}): Promise<T> {
  const { skipCsrf = false, ...requestInit } = init
  const method = (requestInit.method ?? 'GET').toUpperCase()
  if (!skipCsrf && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const token = await getCsrfToken()
    const headers = new Headers(requestInit.headers)
    headers.set('x-csrf-token', token)
    try {
      return await rawRequest<T>(path, { ...requestInit, headers })
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 403) csrfToken = null
      throw error
    }
  }
  return rawRequest<T>(path, requestInit)
}

export const adminApi = {
  async getSession(): Promise<AdminSessionResponse> {
    const result = await request<unknown>('/api/admin/session')
    if (!isRecord(result) || typeof result.authenticated !== 'boolean' || typeof result.configured !== 'boolean' ||
      (result.email !== undefined && (typeof result.email !== 'string' || result.email.length > 320 || hasControlCharacters(result.email))) ||
      (result.authenticated && (!result.configured || typeof result.email !== 'string' || !result.email.trim()))) {
      throw new AdminApiError('The admin session response was invalid.', 502)
    }
    return {
      authenticated: result.authenticated,
      configured: result.configured,
      ...(typeof result.email === 'string' ? { email: result.email } : {}),
    }
  },

  async login(email: string, password: string): Promise<void> {
    const result = await request<unknown>('/api/auth/admin/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
    if (!isRecord(result) || !isRecord(result.user) || result.user.role !== 'admin' ||
      typeof result.csrfToken !== 'string' || !result.csrfToken) {
      throw new AdminApiError('The admin sign-in response was invalid.', 502)
    }
    csrfToken = result.csrfToken
  },

  async getContent(): Promise<{ content: HomepageContent | null; exists: boolean }> {
    const result = await request<unknown>('/api/admin/content')
    if (!isRecord(result) || typeof result.exists !== 'boolean') throw new AdminApiError('The homepage response was invalid.', 502)
    try {
      return { content: validateHomepageContent(result.content), exists: result.exists }
    } catch {
      throw new AdminApiError('The saved homepage content is invalid.', 502)
    }
  },

  async getCatalogueImport(): Promise<CatalogueImportInfo> {
    return parseCatalogueImportInfo(await request<unknown>('/api/admin/catalogue-import'))
  },

  async startCatalogueImport(): Promise<void> {
    const result = await request<unknown>('/api/admin/catalogue-import/start', { method: 'POST', body: '{}' })
    if (!isRecord(result) || result.started !== true || typeof result.databaseName !== 'string' ||
      typeof result.targetFingerprint !== 'string' || !/^[a-f\d]{64}$/i.test(result.targetFingerprint)) {
      throw new AdminApiError('The catalogue import could not be started.', 502)
    }
  },

  async uploadCatalogueSource(relativePath: string, file: File): Promise<void> {
    const query = new URLSearchParams({ path: relativePath })
    const result = await request<unknown>(`/api/admin/catalogue-import/source?${query}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/octet-stream' },
      body: file,
    })
    if (!isRecord(result) || result.uploaded !== true || result.relativePath !== relativePath) {
      throw new AdminApiError('The reviewed source photo could not be staged.', 502)
    }
  },

  async dryRunCatalogueProduct(sourceKey: string): Promise<{ readyToApply: boolean; report: CatalogueImportReport }> {
    const result = await request<unknown>('/api/admin/catalogue-import/dry-run', {
      method: 'POST', body: JSON.stringify({ sourceKey }),
    })
    if (!isRecord(result) || typeof result.readyToApply !== 'boolean') {
      throw new AdminApiError('The product dry-run response is invalid.', 502)
    }
    return { readyToApply: result.readyToApply, report: parseCatalogueImportReport(result.report) }
  },

  async applyCatalogueProduct(sourceKey: string, databaseName: string, targetFingerprint: string): Promise<{ completed: boolean; report: CatalogueImportReport }> {
    const result = await request<unknown>('/api/admin/catalogue-import/apply', {
      method: 'POST', body: JSON.stringify({ sourceKey, databaseName, targetFingerprint }),
    })
    if (!isRecord(result) || typeof result.completed !== 'boolean') {
      throw new AdminApiError('The product import response is invalid.', 502)
    }
    return { completed: result.completed, report: parseCatalogueImportReport(result.report) }
  },

  async cleanupCatalogueImport(): Promise<void> {
    const result = await request<unknown>('/api/admin/catalogue-import/cleanup', { method: 'POST', body: '{}' })
    if (!isRecord(result) || result.cleaned !== true) throw new AdminApiError('Staged source photos could not be cleared.', 502)
  },

  async saveContent(content: HomepageContent): Promise<HomepageContent> {
    const result = await request<unknown>('/api/admin/content', { method: 'POST', body: JSON.stringify(content) })
    try {
      const saved = validateHomepageContent(isRecord(result) ? result.content : undefined)
      if (!saved) throw new TypeError('Missing saved content')
      return saved
    } catch {
      throw new AdminApiError('The saved homepage content could not be read. Reload before continuing.', 502)
    }
  },

  async getProducts(after?: string | null): Promise<{ products: AdminProductChoice[]; pageInfo: AdminPageInfo }> {
    const query = after ? `?after=${encodeURIComponent(after)}` : ''
    const result = await request<unknown>(`/api/admin/products${query}`)
    if (!isRecord(result) || !Array.isArray(result.products) || result.products.length > 100) {
      throw new AdminApiError('The product list is invalid.', 502)
    }
    return { products: result.products.map(parseProductChoice), pageInfo: parsePageInfo(result.pageInfo) }
  },

  async getFiles(after?: string | null): Promise<{ files: AdminMediaChoice[]; pageInfo: AdminPageInfo }> {
    const query = after ? `?after=${encodeURIComponent(after)}` : ''
    const result = await request<unknown>(`/api/admin/files${query}`)
    if (!isRecord(result) || !Array.isArray(result.files) || result.files.length > 100) {
      throw new AdminApiError('The media list is invalid.', 502)
    }
    return { files: result.files.map(parseMediaChoice), pageInfo: parsePageInfo(result.pageInfo) }
  },

  async deleteFile(mediaId: string): Promise<void> {
    await request<void>(`/api/admin/files/${encodeURIComponent(mediaId)}`, { method: 'DELETE' })
  },

  async uploadFile(file: File, altText: string): Promise<{ file: AdminMediaChoice }> {
    const query = new URLSearchParams({ altText })
    const result = await request<unknown>(`/api/admin/files?${query}`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: file,
    })
    if (!isRecord(result)) throw new AdminApiError('The media upload response was invalid.', 502)
    return { file: parseMediaChoice(result.file) }
  },

  async getManagedProducts(after?: string | null): Promise<{ products: AdminProductDetails[]; pageInfo: AdminPageInfo }> {
    const query = after ? `?after=${encodeURIComponent(after)}` : ''
    const result = await request<unknown>(`/api/admin/products/manage${query}`)
    if (!isRecord(result) || !Array.isArray(result.products) || result.products.length > 100) {
      throw new AdminApiError('The managed product list is invalid.', 502)
    }
    return { products: result.products.map(parseManagedProduct), pageInfo: parsePageInfo(result.pageInfo) }
  },

  async getManagedProduct(productId: string): Promise<AdminProductDetails> {
    const result = await request<unknown>(`/api/admin/products/manage/${encodeURIComponent(productId)}`)
    if (!isRecord(result)) throw new AdminApiError('The product details are invalid.', 502)
    return parseManagedProduct(result.product)
  },

  async saveProduct(input: Record<string, unknown>, productId?: string): Promise<AdminProductDetails> {
    const result = await request<unknown>(productId ? `/api/admin/products/manage/${encodeURIComponent(productId)}` : '/api/admin/products', {
      method: productId ? 'PUT' : 'POST', body: JSON.stringify(input),
    })
    if (!isRecord(result)) throw new AdminApiError('The saved product response is invalid.', 502)
    return parseManagedProduct(result.product)
  },

  async getOrders(after: string | null, filters: AdminOrderListFilters): Promise<{ orders: AdminOrder[]; pageInfo: AdminPageInfo }> {
    const query = new URLSearchParams()
    if (after) query.set('after', after)
    const search = filters.search.trim()
    if (search) query.set('search', search)
    if (filters.fulfillment !== 'all') query.set('fulfillment', filters.fulfillment)
    if (filters.payment !== 'all') query.set('payment', filters.payment)
    if (filters.refund !== 'all') query.set('refund', filters.refund)
    if (filters.sort !== 'newest') query.set('sort', filters.sort)
    const suffix = query.size ? `?${query}` : ''
    const result = await request<unknown>(`/api/admin/orders${suffix}`)
    if (!isRecord(result) || !Array.isArray(result.orders) || result.orders.length > 50) {
      throw new AdminApiError('The order list is invalid.', 502)
    }
    return { orders: result.orders.map(parseOrder), pageInfo: parsePageInfo(result.pageInfo) }
  },

  async updateOrderFulfillment(orderId: string, mutation: Record<string, unknown>): Promise<void> {
    await request<void>(`/api/admin/orders/${encodeURIComponent(orderId)}/fulfillment`, {
      method: 'PUT', body: JSON.stringify(mutation),
    })
  },

  async restockRefund(refundId: string, items: Array<{ variantId: string; quantity: number }>): Promise<void> {
    await request<void>(`/api/admin/refunds/${encodeURIComponent(refundId)}/restock`, {
      method: 'POST', body: JSON.stringify({ items }),
    })
  },

  async getSettings(): Promise<AdminStoreSettings> {
    const result = await request<unknown>('/api/admin/settings')
    if (!isRecord(result) || !isRecord(result.settings)) throw new AdminApiError('Store settings are invalid.', 502)
    return result.settings as unknown as AdminStoreSettings
  },

  async saveSetting<K extends keyof AdminStoreSettings>(key: K, value: AdminStoreSettings[K]): Promise<void> {
    await request<void>(`/api/admin/settings/${encodeURIComponent(key)}`, {
      method: 'PUT', body: JSON.stringify(value),
    })
  },

  async logout(): Promise<{ authenticated: false }> {
    const result = await request<unknown>('/api/auth/logout', { method: 'POST' })
    if (!isRecord(result) || result.authenticated !== false) throw new AdminApiError('The sign-out response was invalid.', 502)
    csrfToken = null
    return { authenticated: false }
  },
}
