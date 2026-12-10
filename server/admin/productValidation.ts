const UUID_PATTERN = /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i

export interface AdminVariantInput {
  id?: string
  title: string
  sku: string | null
  pricePaise: number
  compareAtPaise: number | null
  stockQuantity: number
  options: Record<string, string>
  isActive: boolean
}

export interface AdminProductInput {
  handle: string
  title: string
  category: 'candles' | 'bouquets' | 'diffusers' | 'home-decor'
  subtitle: string
  badge: string | null
  description: string
  vendor: string
  status: 'draft' | 'published' | 'archived'
  mediaId: string | null
  imageUrl: string | null
  imageAlt: string | null
  specs: { burnTime?: string; material?: string; scentNotes?: string }
  featured: boolean
  variants: AdminVariantInput[]
  images?: AdminProductImageInput[]
  coverProvided: boolean
}

export interface AdminProductImageInput {
  mediaId: string
  altText: string
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown, label: string, maxLength: number, allowEmpty = true): string {
  if (typeof value !== 'string') throw new TypeError(`${label} must be text.`)
  const result = value.trim()
  const hasControls = Array.from(result).some((character) => {
    const code = character.codePointAt(0) ?? 0
    return code < 32 || code === 127
  })
  if ((!allowEmpty && !result) || result.length > maxLength || hasControls) throw new TypeError(`${label} is invalid.`)
  return result
}

function price(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 100_000_000_000) {
    throw new TypeError(`${label} must be a valid positive price in paise.`)
  }
  return value
}

function mapOptions(value: unknown): Record<string, string> {
  if (!record(value) || Object.keys(value).length > 10) throw new TypeError('Variant options are invalid.')
  const options: Record<string, string> = {}
  for (const [key, rawValue] of Object.entries(value)) {
    const name = text(key, 'Option name', 80, false)
    options[name] = text(rawValue, 'Option value', 100, false)
  }
  return options
}

function mapVariant(value: unknown): AdminVariantInput {
  if (!record(value)) throw new TypeError('Product variants are invalid.')
  const id = value.id === undefined ? undefined : text(value.id, 'Variant ID', 36, false)
  if (id && !UUID_PATTERN.test(id)) throw new TypeError('Variant ID is invalid.')
  const title = text(value.title, 'Variant title', 180, false)
  const skuValue = value.sku === null || value.sku === undefined ? '' : text(value.sku, 'Variant SKU', 100)
  const sku = skuValue || null
  if (sku && !/^[A-Za-z\d._-]+$/.test(sku)) throw new TypeError('Variant SKU is invalid.')
  const pricePaise = price(value.pricePaise, 'Variant price')
  const compareAtPaise = value.compareAtPaise === null || value.compareAtPaise === undefined
    ? null
    : price(value.compareAtPaise, 'Compare-at price')
  if (compareAtPaise !== null && compareAtPaise < pricePaise) {
    throw new TypeError('Compare-at price cannot be lower than the variant price.')
  }
  if (typeof value.stockQuantity !== 'number' || !Number.isSafeInteger(value.stockQuantity) ||
    value.stockQuantity < 0 || value.stockQuantity > 1_000_000) {
    throw new TypeError('Variant stock quantity is invalid.')
  }
  if (value.isActive !== undefined && typeof value.isActive !== 'boolean') throw new TypeError('Variant status is invalid.')
  return {
    ...(id ? { id } : {}),
    title,
    sku,
    pricePaise,
    compareAtPaise,
    stockQuantity: value.stockQuantity,
    options: mapOptions(value.options ?? {}),
    isActive: value.isActive !== false,
  }
}

function mapSpecs(value: unknown): AdminProductInput['specs'] {
  if (!record(value)) throw new TypeError('Product specifications are invalid.')
  const specs: AdminProductInput['specs'] = {}
  for (const key of ['burnTime', 'material', 'scentNotes'] as const) {
    const item = value[key]
    if (item !== undefined && item !== '') specs[key] = text(item, 'Product specification', 180)
  }
  return specs
}

function mapProductImages(value: unknown): AdminProductImageInput[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > 40) throw new TypeError('A product gallery can contain at most 40 images.')
  const images = value.map((item) => {
    if (!record(item)) throw new TypeError('Product gallery images are invalid.')
    const mediaId = text(item.mediaId, 'Gallery media ID', 36, false)
    if (!UUID_PATTERN.test(mediaId)) throw new TypeError('Gallery media ID is invalid.')
    return { mediaId, altText: text(item.altText ?? '', 'Gallery image description', 300) }
  })
  if (new Set(images.map((image) => image.mediaId)).size !== images.length) {
    throw new TypeError('Product gallery media IDs must be unique.')
  }
  return images
}

export function validateAdminProductInput(value: unknown): AdminProductInput {
  if (!record(value)) throw new TypeError('Product details are required.')
  const title = text(value.title, 'Product title', 240, false)
  const requestedHandle = typeof value.handle === 'string' ? value.handle.trim().toLowerCase() : ''
  const handle = requestedHandle || title.toLowerCase().replace(/[^a-z\d]+/g, '-').replace(/^-|-$/g, '') || 'product'
  if (!/^[a-z\d]+(?:-[a-z\d]+)*$/.test(handle) || handle.length > 180) throw new TypeError('Product handle is invalid.')
  const category = value.category
  if (category !== 'candles' && category !== 'bouquets' && category !== 'diffusers' && category !== 'home-decor') {
    throw new TypeError('Product category is invalid.')
  }
  const status = value.status ?? 'draft'
  if (status !== 'draft' && status !== 'published' && status !== 'archived') throw new TypeError('Product status is invalid.')
  if (value.featured !== undefined && typeof value.featured !== 'boolean') throw new TypeError('Featured status is invalid.')
  const featured = value.featured === true

  const mediaId = value.mediaId === undefined || value.mediaId === null || value.mediaId === ''
    ? null
    : text(value.mediaId, 'Media ID', 36, false)
  if (mediaId && !UUID_PATTERN.test(mediaId)) throw new TypeError('Product media ID is invalid.')
  const imageUrl = value.imageUrl === undefined || value.imageUrl === null || value.imageUrl === ''
    ? null
    : text(value.imageUrl, 'Product image URL', 1024, false)
  if (imageUrl && !/^\/(?:images|uploads)\/[A-Za-z\d._~!$&'()*+,;=:@/-]+$/.test(imageUrl)) {
    throw new TypeError('Product image URL must reference a local media file.')
  }
  const imageAlt = value.imageAlt === undefined || value.imageAlt === null
    ? null
    : text(value.imageAlt, 'Image description', 300)
  if (mediaId && !imageUrl) throw new TypeError('Select a media file URL for the product image.')

  if (!Array.isArray(value.variants) || value.variants.length < 1 || value.variants.length > 20) {
    throw new TypeError('A product must have between one and twenty variants.')
  }
  const variants = value.variants.map(mapVariant)
  const images = mapProductImages(value.images)
  const ids = variants.flatMap((variant) => variant.id ? [variant.id] : [])
  if (new Set(ids).size !== ids.length) throw new TypeError('Product variant IDs must be unique.')
  const skus = variants.flatMap((variant) => variant.sku ? [variant.sku.toLowerCase()] : [])
  if (new Set(skus).size !== skus.length) throw new TypeError('Variant SKU values must be unique within the product.')

  return {
    handle,
    title,
    category,
    subtitle: text(value.subtitle ?? '', 'Product subtitle', 300),
    badge: value.badge === null || value.badge === undefined || value.badge === '' ? null : text(value.badge, 'Product badge', 120),
    description: text(value.description ?? '', 'Product description', 8000),
    vendor: text(value.vendor ?? 'Mausam Artwork', 'Vendor', 160, false),
    status,
    mediaId,
    imageUrl,
    imageAlt,
    specs: mapSpecs(value.specs ?? {}),
    featured,
    variants,
    ...(images === undefined ? {} : { images }),
    coverProvided: ['mediaId', 'imageUrl', 'imageAlt'].some((key) => Object.hasOwn(value, key)),
  }
}
