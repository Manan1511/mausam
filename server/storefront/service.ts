import { randomUUID } from 'node:crypto'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'
import { calculateLineTotal, formatPaise } from '../domain/money.js'
import type { StoreProductCategory, StorefrontImage } from '../../src/types/commerce.js'

const PAGE_SIZE = 100
const CART_TTL_DAYS = 30

interface ProductRow extends RowDataPacket {
  id: string
  handle: string
  title: string
  category: StoreProductCategory | null
  subtitle: string
  badge: string | null
  description: string
  vendor: string
  status: string
  media_id: string | null
  image_url: string | null
  image_alt: string | null
  specs_json: string
  featured: number
  variant_id: string
  variant_title: string
  sku: string | null
  price_paise: number | string
  compare_at_paise: number | string | null
  stock_quantity: number | string
  options_json: string
  is_active: number
  reserved_quantity: number | string
}

interface CartRow extends RowDataPacket {
  id: string
  variant_id: string
  quantity: number | string
  product_title: string
  variant_title: string
  handle: string
  category: StoreProductCategory | null
  image_url: string | null
  price_paise: number | string
}

interface CartRecord extends RowDataPacket {
  id: string
  session_id: string
  user_id: string | null
  revision: number
}

export interface StorefrontVariant {
  id: string
  title: string
  sku: string | null
  availableForSale: boolean
  price: { amount: string; currencyCode: 'INR' }
  selectedOptions: Array<{ name: string; value: string }>
  availableQuantity: number
}

export interface StorefrontProduct {
  id: string
  handle: string
  title: string
  status: string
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
  variants: StorefrontVariant[]
  specs: { burnTime?: string; material?: string; scentNotes?: string }
}

export interface PageInfo {
  hasNextPage: boolean
  endCursor: string | null
}

export interface NativeCart {
  id: string
  revision: number
  lines: Array<{
    id: string
    variantId: string
    quantity: number
    title: string
    variantTitle: string
    productHandle: string
  category: StoreProductCategory | null
    imageUrl: string | null
    unitPrice: { amount: string; currencyCode: 'INR' }
  }>
  subtotal: { amount: string; currencyCode: 'INR' }
  total: { amount: string; currencyCode: 'INR' }
}

export interface PublicStoreSettings {
  contact: { email: string; phone: string; whatsapp: string }
  policies: { shipping: string; returns: string; privacy: string; terms: string }
}

export type CartMutation =
  | { action: 'read' | 'create'; cartId?: string }
  | { action: 'add'; cartId?: string; variantId: string; quantity: number }
  | { action: 'update'; cartId: string; lineId: string; quantity: number }
  | { action: 'remove'; cartId: string; lineId: string }

export class StorefrontError extends Error {
  constructor(readonly code: 'not_found' | 'unavailable' | 'invalid' | 'out_of_stock' | 'attempt_in_progress', message: string, readonly status: number) {
    super(message)
    this.name = 'StorefrontError'
  }
}

function safeJsonObject(value: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(value)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
  } catch {
    return {}
  }
}

function pageOffset(cursor: string | null | undefined): number {
  if (!cursor) return 0
  try {
    const offset = Number(Buffer.from(cursor, 'base64url').toString('utf8'))
    return Number.isSafeInteger(offset) && offset >= 0 && offset <= 100_000 ? offset : 0
  } catch {
    return 0
  }
}

export function nextPageInfo(offset: number, hasMore: boolean): PageInfo {
  return {
    hasNextPage: hasMore,
    endCursor: hasMore ? Buffer.from(String(offset + PAGE_SIZE)).toString('base64url') : null,
  }
}

function mapProducts(rows: ProductRow[]): StorefrontProduct[] {
  const products = new Map<string, StorefrontProduct>()
  for (const row of rows) {
    let product = products.get(row.id)
    if (!product) {
      const specs = safeJsonObject(row.specs_json)
      product = {
        id: row.id,
        handle: row.handle,
        title: row.title,
        status: row.status,
        category: row.category,
        subtitle: row.subtitle,
        badge: row.badge,
        description: row.description,
        vendor: row.vendor,
        availableForSale: false,
        image: row.image_url ? { id: row.media_id ?? undefined, url: row.image_url, altText: row.image_alt } : null,
        images: row.image_url ? [{
          id: row.media_id ?? row.image_url,
          url: row.image_url,
          altText: row.image_alt,
          width: null,
          height: null,
          srcSet: '',
          position: 0,
        }] : [],
        priceRange: {
          min: { amount: '0.00', currencyCode: 'INR' },
          max: { amount: '0.00', currencyCode: 'INR' },
        },
        variants: [],
        specs: {
          ...(specs.burnTime ? { burnTime: specs.burnTime } : {}),
          ...(specs.material ? { material: specs.material } : {}),
          ...(specs.scentNotes ? { scentNotes: specs.scentNotes } : {}),
        },
      }
      products.set(row.id, product)
    }

    const price = Number(row.price_paise)
    const availableQuantity = Math.max(0, Number(row.stock_quantity) - Number(row.reserved_quantity))
    product.variants.push({
      id: row.variant_id,
      title: row.variant_title,
      sku: row.sku,
      availableForSale: row.status === 'published' && Boolean(row.is_active) && availableQuantity > 0,
      price: { amount: formatPaise(price), currencyCode: 'INR' },
      selectedOptions: Object.entries(safeJsonObject(row.options_json)).map(([name, value]) => ({ name, value })),
      availableQuantity: row.status === 'published' && Boolean(row.is_active) ? availableQuantity : 0,
    })
    product.availableForSale ||= row.status === 'published' && Boolean(row.is_active) && availableQuantity > 0

    const prices = product.variants.map((variant) => BigInt(variant.price.amount.replace('.', '')))
    const min = prices.reduce((value, price) => price < value ? price : value)
    const max = prices.reduce((value, price) => price > value ? price : value)
    product.priceRange = {
      min: { amount: formatPaise(Number(min)), currencyCode: 'INR' },
      max: { amount: formatPaise(Number(max)), currencyCode: 'INR' },
    }
  }
  return [...products.values()]
}

interface GalleryRow extends RowDataPacket {
  product_id: string
  media_id: string
  position: number | string
  alt_text: string
  public_url: string
  media_alt_text: string
  media_width: number | string | null
  media_height: number | string | null
  canonical_url: string | null
  canonical_width: number | string | null
  canonical_height: number | string | null
  card_url: string | null
  card_width: number | string | null
  card_height: number | string | null
  thumbnail_url: string | null
  thumbnail_width: number | string | null
  thumbnail_height: number | string | null
}

function dimension(value: number | string | null): number | null {
  if (value === null) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
}

function imageFromGalleryRow(row: GalleryRow): StorefrontImage {
  const canonicalUrl = row.canonical_url ?? row.public_url
  const canonicalWidth = dimension(row.canonical_width) ?? dimension(row.media_width)
  const canonicalHeight = dimension(row.canonical_height) ?? dimension(row.media_height)
  const candidates: Array<{ url: string | null; width: number | null; priority: number }> = [
    { url: row.thumbnail_url, width: dimension(row.thumbnail_width), priority: 0 },
    { url: row.card_url, width: dimension(row.card_width), priority: 1 },
    { url: canonicalUrl, width: canonicalWidth, priority: 2 },
    { url: row.public_url, width: dimension(row.media_width), priority: 1 },
  ]
  const byWidth = new Map<number, { url: string; priority: number }>()
  for (const candidate of candidates) {
    if (!candidate.url || !candidate.width) continue
    const current = byWidth.get(candidate.width)
    if (!current || candidate.priority > current.priority) {
      byWidth.set(candidate.width, { url: candidate.url, priority: candidate.priority })
    }
  }
  const srcSet = [...byWidth.entries()]
    .sort(([left], [right]) => left - right)
    .map(([width, candidate]) => `${candidate.url} ${width}w`)
    .join(', ')
  return {
    id: row.media_id,
    url: canonicalUrl,
    altText: row.alt_text || row.media_alt_text || null,
    width: canonicalWidth,
    height: canonicalHeight,
    srcSet,
    position: Number(row.position),
    ...(row.thumbnail_url ? { thumbnailUrl: row.thumbnail_url } : {}),
  }
}

async function loadProductImageRows(pool: Pool, ids: string[]): Promise<GalleryRow[]> {
  if (ids.length === 0) return []
  const placeholders = ids.map(() => '?').join(', ')
  const [rows] = await pool.execute<GalleryRow[]>(
    `SELECT pi.product_id, pi.media_id, pi.position, pi.alt_text,
       m.public_url, m.alt_text AS media_alt_text, m.width AS media_width, m.height AS media_height,
       canonical.public_url AS canonical_url, canonical.width AS canonical_width, canonical.height AS canonical_height,
       card.public_url AS card_url, card.width AS card_width, card.height AS card_height,
       thumbnail.public_url AS thumbnail_url, thumbnail.width AS thumbnail_width, thumbnail.height AS thumbnail_height
     FROM product_images pi
     JOIN media m ON m.id = pi.media_id
     LEFT JOIN media_derivatives canonical ON canonical.media_id = pi.media_id AND canonical.derivative_kind = 'canonical'
     LEFT JOIN media_derivatives card ON card.media_id = pi.media_id AND card.derivative_kind = 'card'
     LEFT JOIN media_derivatives thumbnail ON thumbnail.media_id = pi.media_id AND thumbnail.derivative_kind = 'thumbnail'
     WHERE pi.product_id IN (${placeholders})
     ORDER BY pi.product_id, pi.position`,
    ids,
  )
  return rows
}

function attachProductImages(products: StorefrontProduct[], rows: GalleryRow[]): void {
  const imagesByProduct = new Map<string, StorefrontImage[]>()
  for (const row of rows) {
    const images = imagesByProduct.get(row.product_id) ?? []
    images.push(imageFromGalleryRow(row))
    imagesByProduct.set(row.product_id, images)
  }
  for (const product of products) {
    const images = imagesByProduct.get(product.id)
    if (!images?.length) continue
    images.sort((left, right) => left.position - right.position)
    product.images = images
    const cover = images[0]
    product.image = cover ? { id: cover.id, url: cover.url, altText: cover.altText } : null
  }
}

const catalogSelect = `SELECT p.id, p.handle, p.title, p.category, p.subtitle, p.badge,
       p.description, p.vendor, p.status, p.media_id, p.image_url, p.image_alt, p.specs_json, p.featured,
       v.id AS variant_id, v.title AS variant_title, v.sku, v.price_paise, v.compare_at_paise,
       v.stock_quantity, v.options_json, v.is_active,
       COALESCE((SELECT SUM(r.quantity) FROM inventory_reservations r
                 WHERE r.variant_id = v.id AND r.status = 'reserved' AND r.expires_at > CURRENT_TIMESTAMP(3)), 0) AS reserved_quantity
       FROM products p JOIN product_variants v ON v.product_id = p.id`

export async function listCatalog(
  pool: Pool,
  { after, admin = false, handle, featuredOnly = false }: { after?: string | null; admin?: boolean; handle?: string; featuredOnly?: boolean } = {},
): Promise<{ products: StorefrontProduct[]; pageInfo: PageInfo }> {
  const offset = pageOffset(after)
  const visibility = admin ? '' : "WHERE p.status = 'published' AND EXISTS (SELECT 1 FROM product_variants active_variant WHERE active_variant.product_id = p.id AND active_variant.is_active = 1)"
  const ordering = admin ? 'ORDER BY p.updated_at DESC, p.id' : 'ORDER BY p.featured DESC, p.id'
  const [idRows] = await pool.execute<Array<RowDataPacket & { id: string }>>(
    `SELECT p.id FROM products p ${visibility} ${handle && !admin ? 'AND p.handle = ?' : ''} ${featuredOnly && !admin ? 'AND p.featured = 1' : ''} ${ordering} LIMIT ? OFFSET ?`,
    [...(handle && !admin ? [handle] : []), PAGE_SIZE + 1, offset],
  )
  const hasMore = idRows.length > PAGE_SIZE
  const ids = idRows.slice(0, PAGE_SIZE).map((row) => row.id)
  if (ids.length === 0) return { products: [], pageInfo: nextPageInfo(offset, false) }
  const placeholders = ids.map(() => '?').join(', ')
  const [productResult, imageRows] = await Promise.all([
    pool.execute<ProductRow[]>(
      `${catalogSelect} WHERE p.id IN (${placeholders}) ${admin ? '' : 'AND v.is_active = 1'} ${ordering}`,
      ids,
    ),
    loadProductImageRows(pool, ids),
  ])
  const products = mapProducts(productResult[0])
  attachProductImages(products, imageRows)
  return { products, pageInfo: nextPageInfo(offset, hasMore) }
}

export async function listShopPage(pool: Pool, options: { category: string; search: string; sort: string; page: number }) {
  const validCategories = ['all', 'candles', 'bouquets', 'diffusers', 'home-decor']
  if (!validCategories.includes(options.category) || !['featured', 'price-asc', 'price-desc'].includes(options.sort) || options.search.length > 100 || !Number.isSafeInteger(options.page) || options.page < 0 || options.page > 6250) throw new StorefrontError('invalid', 'Invalid catalogue filters.', 400)
  const visibility = "p.status = 'published' AND EXISTS (SELECT 1 FROM product_variants av WHERE av.product_id = p.id AND av.is_active = 1)"
  const conditions = [visibility]
  const values: unknown[] = []
  if (options.category !== 'all') { conditions.push('p.category = ?'); values.push(options.category) }
  if (options.search) { conditions.push("POSITION(LOWER(?) IN LOWER(CONCAT_WS(' ', p.title, p.subtitle, p.description, p.vendor, p.category))) > 0"); values.push(options.search) }
  const ordering = options.sort === 'featured' ? 'p.featured DESC, p.id' : `(SELECT MIN(v.price_paise) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) ${options.sort === 'price-asc' ? 'ASC' : 'DESC'}, p.id`
  const [[idRows], [countRows]] = await Promise.all([
    pool.execute<Array<RowDataPacket & { id: string }>>(`SELECT p.id FROM products p WHERE ${conditions.join(' AND ')} ORDER BY ${ordering} LIMIT ? OFFSET ?`, [...values, 17, options.page * 16]),
    pool.execute<Array<RowDataPacket & { category: string; count: number | string }>>(`SELECT p.category, COUNT(*) AS count FROM products p WHERE ${visibility} GROUP BY p.category`),
  ])
  const counts: Record<string, number> = { all: 0, candles: 0, bouquets: 0, diffusers: 0, 'home-decor': 0 }
  for (const row of countRows) { const count = Number(row.count); counts.all = (counts.all ?? 0) + count; if (row.category in counts && row.category !== 'all') counts[row.category] = count }
  const ids = idRows.slice(0, 16).map((row) => row.id)
  if (!ids.length) return { products: [], counts, hasNextPage: false }
  const placeholders = ids.map(() => '?').join(', ')
  const [productResult, images] = await Promise.all([
    pool.execute<ProductRow[]>(`${catalogSelect} WHERE p.id IN (${placeholders}) AND v.is_active = 1`, ids),
    loadProductImageRows(pool, ids),
  ])
  const mapped = mapProducts(productResult[0])
  attachProductImages(mapped, images)
  const byId = new Map(mapped.map((product) => [product.id, product]))
  return { products: ids.flatMap((id) => { const product = byId.get(id); return product ? [product] : [] }), counts, hasNextPage: idRows.length > 16 }
}

export async function readHomepage(pool: Pool): Promise<unknown | null> {
  const [rows] = await pool.execute<Array<RowDataPacket & { payload_json: string }>>(
    'SELECT payload_json FROM content_records WHERE content_key = ? LIMIT 1',
    ['homepage'],
  )
  if (!rows[0]) return null
  try {
    return JSON.parse(rows[0].payload_json) as unknown
  } catch {
    throw new StorefrontError('unavailable', 'The saved homepage content is invalid.', 503)
  }
}

function parseSettingsObject(value: string, key: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value)
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>
  } catch {
    // Rejected below.
  }
  throw new StorefrontError('unavailable', `The ${key} settings are unavailable.`, 503)
}

function settingText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export async function readPublicContact(pool: Pool): Promise<PublicStoreSettings['contact']> {
  const [rows] = await pool.execute<Array<RowDataPacket & { value_json: string }>>(
    "SELECT value_json FROM site_settings WHERE setting_key = 'contact' LIMIT 1",
  )
  const contact = parseSettingsObject(rows[0]?.value_json ?? '', 'contact')
  return { email: settingText(contact.email), phone: settingText(contact.phone), whatsapp: settingText(contact.whatsapp) }
}

export async function readPublicSettings(pool: Pool): Promise<PublicStoreSettings> {
  const [rows] = await pool.execute<Array<RowDataPacket & { setting_key: string; value_json: string }>>(
    "SELECT setting_key, value_json FROM site_settings WHERE setting_key IN ('contact', 'policies')",
  )
  const values = new Map(rows.map((row) => [row.setting_key, row.value_json]))
  const contact = parseSettingsObject(values.get('contact') ?? '', 'contact')
  const policies = parseSettingsObject(values.get('policies') ?? '', 'policy')
  return {
    contact: {
      email: settingText(contact.email),
      phone: settingText(contact.phone),
      whatsapp: settingText(contact.whatsapp),
    },
    policies: {
      shipping: settingText(policies.shipping),
      returns: settingText(policies.returns),
      privacy: settingText(policies.privacy),
      terms: settingText(policies.terms),
    },
  }
}

async function inTransaction<T>(pool: Pool, action: (connection: PoolConnection) => Promise<T>): Promise<T> {
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const result = await action(connection)
    await connection.commit()
    return result
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

async function lockVariant(connection: PoolConnection, variantId: string): Promise<{ stock: number; published: boolean; active: boolean }> {
  const [rows] = await connection.execute<Array<RowDataPacket & { stock_quantity: number | string; status: string; is_active: number }>>(
    `SELECT v.stock_quantity, v.is_active, p.status FROM product_variants v
     JOIN products p ON p.id = v.product_id WHERE v.id = ? FOR UPDATE`,
    [variantId],
  )
  if (!rows[0]) throw new StorefrontError('not_found', 'That product is no longer available.', 404)
  return { stock: Number(rows[0].stock_quantity), published: rows[0].status === 'published', active: Boolean(rows[0].is_active) }
}

async function reservedQuantity(connection: PoolConnection, variantId: string): Promise<number> {
  // Callers lock the variant row first, matching checkout's inventory locking.
  const [rows] = await connection.execute<Array<RowDataPacket & { quantity: number | string }>>(
    `SELECT COALESCE(SUM(quantity), 0) AS quantity FROM inventory_reservations
     WHERE variant_id = ? AND status = 'reserved' AND expires_at > CURRENT_TIMESTAMP(3)`,
    [variantId],
  )
  return Number(rows[0]?.quantity ?? 0)
}

async function findOrCreateCart(
  connection: PoolConnection,
  sessionId: string,
  userId: string | null,
  cartId?: string,
  recoverStaleId = false,
): Promise<CartRecord> {
  if (cartId) {
    const [rows] = await connection.execute<CartRecord[]>(
      `SELECT id, session_id, user_id, revision FROM carts
       WHERE id = ? AND session_id = ? AND status = 'active' AND expires_at > CURRENT_TIMESTAMP(3) FOR UPDATE`,
      [cartId, sessionId],
    )
    if (rows[0]) return rows[0]
    if (!recoverStaleId) throw new StorefrontError('not_found', 'Your bag is unavailable. Refresh and try again.', 404)
  }

  const [rows] = await connection.execute<CartRecord[]>(
    `SELECT id, session_id, user_id, revision FROM carts
     WHERE session_id = ? AND status = 'active' AND expires_at > CURRENT_TIMESTAMP(3)
     ORDER BY updated_at DESC LIMIT 1 FOR UPDATE`,
    [sessionId],
  )
  if (rows[0]) return rows[0]
  const id = randomUUID()
  await connection.execute(
    `INSERT INTO carts (id, session_id, user_id, status, revision, expires_at)
     VALUES (?, ?, ?, 'active', 0, CURRENT_TIMESTAMP(3) + (${CART_TTL_DAYS} * INTERVAL '1 day'))`,
    [id, sessionId, userId],
  )
  return { id, session_id: sessionId, user_id: userId, revision: 0 } as CartRecord
}

async function loadCart(connection: PoolConnection, cart: CartRecord): Promise<NativeCart> {
  const [rows] = await connection.execute<CartRow[]>(
    `SELECT v.id AS variant_id, cl.quantity, p.title AS product_title, v.title AS variant_title,
       p.handle, p.category, p.image_url, v.price_paise
     FROM cart_lines cl JOIN product_variants v ON v.id = cl.variant_id
     JOIN products p ON p.id = v.product_id WHERE cl.cart_id = ? ORDER BY cl.created_at`,
    [cart.id],
  )
  let subtotalPaise = 0
  const lines = rows.map((row) => {
    const quantity = Number(row.quantity)
    const price = Number(row.price_paise)
    subtotalPaise += calculateLineTotal(price, quantity)
    return {
      id: row.variant_id,
      variantId: row.variant_id,
      quantity,
      title: row.product_title,
      variantTitle: row.variant_title,
      productHandle: row.handle,
      category: row.category,
      imageUrl: row.image_url,
      unitPrice: { amount: formatPaise(price), currencyCode: 'INR' as const },
    }
  })
  const amount = formatPaise(subtotalPaise)
  return {
    id: cart.id,
    revision: Number(cart.revision),
    lines,
    subtotal: { amount, currencyCode: 'INR' },
    total: { amount, currencyCode: 'INR' },
  }
}

export async function mutateCart(
  pool: Pool,
  session: { id: string; userId: string | null },
  operation: CartMutation,
): Promise<NativeCart> {
  return inTransaction(pool, async (connection) => {
    const cart = await findOrCreateCart(connection, session.id, session.userId, operation.cartId, operation.action === 'read')
    if (operation.action !== 'read') {
      const [attemptRows] = await connection.execute<Array<RowDataPacket & { id: string }>>(
        `SELECT id FROM checkout_attempts WHERE cart_id = ?
         AND status IN ('creating', 'pending', 'authorized', 'uncertain', 'reconciliation_required')
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [cart.id],
      )
      if (attemptRows[0]) {
        throw new StorefrontError('attempt_in_progress', 'Your bag is reserved for an existing payment. Continue checkout to retry, or wait for the payment status to be resolved before changing it.', 409)
      }
    }
    if (operation.action === 'add') {
      if (!Number.isSafeInteger(operation.quantity) || operation.quantity < 1 || operation.quantity > 99) {
        throw new StorefrontError('invalid', 'Choose a quantity from 1 to 99.', 400)
      }
      const variant = await lockVariant(connection, operation.variantId)
      const reserved = await reservedQuantity(connection, operation.variantId)
      if (!variant.published || !variant.active || variant.stock - reserved < operation.quantity) {
        throw new StorefrontError('out_of_stock', 'That item does not have enough stock right now.', 409)
      }
      const [existingRows] = await connection.execute<Array<RowDataPacket & { quantity: number | string }>>(
        'SELECT quantity FROM cart_lines WHERE cart_id = ? AND variant_id = ? FOR UPDATE',
        [cart.id, operation.variantId],
      )
      const quantity = Number(existingRows[0]?.quantity ?? 0) + operation.quantity
      if (quantity > 99 || variant.stock - reserved < quantity) {
        throw new StorefrontError('out_of_stock', 'That item does not have enough stock right now.', 409)
      }
      await connection.execute(
        `INSERT INTO cart_lines (cart_id, variant_id, quantity) VALUES (?, ?, ?)
         ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = EXCLUDED.quantity`,
        [cart.id, operation.variantId, quantity],
      )
    } else if (operation.action === 'update') {
      if (!Number.isSafeInteger(operation.quantity) || operation.quantity < 1 || operation.quantity > 99) {
        throw new StorefrontError('invalid', 'Choose a quantity from 1 to 99.', 400)
      }
      const variant = await lockVariant(connection, operation.lineId)
      const reserved = await reservedQuantity(connection, operation.lineId)
      if (!variant.published || !variant.active || variant.stock - reserved < operation.quantity) {
        throw new StorefrontError('out_of_stock', 'That item does not have enough stock right now.', 409)
      }
      const [result] = await connection.execute(
        'UPDATE cart_lines SET quantity = ? WHERE cart_id = ? AND variant_id = ?',
        [operation.quantity, cart.id, operation.lineId],
      )
      if ('affectedRows' in result && result.affectedRows === 0) {
        throw new StorefrontError('not_found', 'That item is no longer in your bag.', 404)
      }
    } else if (operation.action === 'remove') {
      const [result] = await connection.execute(
        'DELETE FROM cart_lines WHERE cart_id = ? AND variant_id = ?',
        [cart.id, operation.lineId],
      )
      if ('affectedRows' in result && result.affectedRows === 0) {
        throw new StorefrontError('not_found', 'That item is no longer in your bag.', 404)
      }
    }

    if (operation.action !== 'read') {
      await connection.execute('UPDATE carts SET revision = revision + 1 WHERE id = ?', [cart.id])
      cart.revision = Number(cart.revision) + 1
    }
    return loadCart(connection, cart)
  })
}

export async function transferCartsToSession(
  pool: Pool,
  oldSessionId: string,
  nextSessionId: string,
  userId: string | null,
): Promise<void> {
  await pool.execute(
    `UPDATE carts SET session_id = ?, user_id = ?
     WHERE session_id = ? AND status = 'active'`,
    [nextSessionId, userId, oldSessionId],
  )
}
