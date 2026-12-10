import { randomUUID } from 'node:crypto'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'
import {
  validateAdminProductInput,
  type AdminProductImageInput,
  type AdminProductInput,
  type AdminVariantInput,
} from './productValidation.js'

interface ProductRow extends RowDataPacket {
  id: string
  handle: string
  title: string
  category: string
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
  published_at: Date | string | null
}

interface VariantRow extends RowDataPacket {
  id: string
  title: string
  sku: string | null
  price_paise: number | string
  compare_at_paise: number | string | null
  stock_quantity: number | string
  is_active: number
  options_json: string
  reserved_quantity: number | string
}

export interface ProductGalleryItem {
  mediaId: string
  url: string
  altText: string
}

interface ProductGalleryRow extends RowDataPacket {
  media_id: string
  public_url: string
  alt_text: string
  position: number | string
}

export class ProductAdminError extends Error {
  constructor(readonly code: 'not_found' | 'invalid' | 'conflict', message: string, readonly status: number) {
    super(message)
    this.name = 'ProductAdminError'
  }
}

async function transaction<T>(pool: Pool, action: (connection: PoolConnection) => Promise<T>): Promise<T> {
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

async function resolveMedia(connection: PoolConnection, input: AdminProductInput) {
  if (!input.imageUrl) {
    if (input.mediaId) throw new ProductAdminError('invalid', 'Choose a valid product image.', 400)
    return { id: null, url: null, alt: null }
  }
  const [rows] = await connection.execute<Array<RowDataPacket & { id: string; public_url: string; alt_text: string }>>(
    input.mediaId
      ? 'SELECT id, public_url, alt_text FROM media WHERE id = ? LIMIT 1 FOR UPDATE'
      : 'SELECT id, public_url, alt_text FROM media WHERE public_url = ? LIMIT 1 FOR UPDATE',
    [input.mediaId ?? input.imageUrl],
  )
  const media = rows[0]
  if (!media || media.public_url !== input.imageUrl) {
    throw new ProductAdminError('invalid', 'Choose an image from the site media library.', 400)
  }
  return { id: media.id, url: media.public_url, alt: input.imageAlt ?? media.alt_text }
}

async function resolveGalleryImages(
  connection: PoolConnection,
  images: readonly AdminProductImageInput[],
): Promise<ProductGalleryItem[]> {
  if (images.length === 0) return []
  const ids = images.map((image) => image.mediaId)
  const placeholders = ids.map(() => '?').join(', ')
  const [rows] = await connection.execute<Array<RowDataPacket & { id: string; public_url: string; alt_text: string }>>(
    `SELECT id, public_url, alt_text FROM media WHERE id IN (${placeholders}) ORDER BY id FOR UPDATE`,
    [...ids],
  )
  const mediaById = new Map(rows.map((media) => [media.id, media]))
  if (mediaById.size !== ids.length) throw new ProductAdminError('invalid', 'A gallery image is not in the site media library.', 400)
  return images.map((image) => {
    const media = mediaById.get(image.mediaId)
    if (!media) throw new ProductAdminError('invalid', 'A gallery image is not in the site media library.', 400)
    return { mediaId: media.id, url: media.public_url, altText: image.altText }
  })
}

async function lockExistingGalleryMedia(connection: PoolConnection, productId: string): Promise<void> {
  await connection.execute(
    `SELECT m.id FROM media m
     WHERE m.id IN (
       SELECT media_id FROM products WHERE id = ? AND media_id IS NOT NULL
       UNION
       SELECT media_id FROM product_images WHERE product_id = ?
     )
     ORDER BY m.id FOR UPDATE`,
    [productId, productId],
  )
}

async function readProductGallery(connection: PoolConnection, productId: string): Promise<ProductGalleryItem[]> {
  const [rows] = await connection.execute<ProductGalleryRow[]>(
    `SELECT pi.media_id, pi.position, pi.alt_text, m.public_url
     FROM product_images pi JOIN media m ON m.id = pi.media_id
     WHERE pi.product_id = ? ORDER BY pi.position FOR UPDATE`,
    [productId],
  )
  return rows.map((row) => ({ mediaId: row.media_id, url: row.public_url, altText: row.alt_text }))
}

export function mergeProductGallery(
  submitted: readonly ProductGalleryItem[] | undefined,
  existing: readonly ProductGalleryItem[],
  legacyCover: ProductGalleryItem | null | undefined,
): ProductGalleryItem[] {
  if (submitted !== undefined) return submitted.map((image) => ({ ...image }))
  if (legacyCover === undefined) return existing.map((image) => ({ ...image }))
  if (!legacyCover) return []
  const priorCover = existing.find((image) => image.mediaId === legacyCover.mediaId)
  const cover = priorCover ? { ...priorCover, altText: legacyCover.altText || priorCover.altText } : legacyCover
  return [cover, ...existing.filter((image) => image.mediaId !== cover.mediaId).map((image) => ({ ...image }))]
}

async function persistProductGallery(
  connection: PoolConnection,
  productId: string,
  images: readonly ProductGalleryItem[],
): Promise<void> {
  await connection.execute('DELETE FROM product_images WHERE product_id = ?', [productId])
  for (const [position, image] of images.entries()) {
    await connection.execute(
      `INSERT INTO product_images (id, product_id, media_id, position, alt_text)
       VALUES (?, ?, ?, ?, ?)`,
      [randomUUID(), productId, image.mediaId, position, image.altText],
    )
  }
}

async function writeStockMovement(
  connection: PoolConnection,
  variantId: string,
  adminId: string,
  delta: number,
  reference: string,
): Promise<void> {
  if (delta === 0) return
  await connection.execute(
    `INSERT INTO inventory_movements (id, variant_id, actor_user_id, movement_type, quantity_delta, reference)
     VALUES (?, ?, ?, 'adjustment', ?, ?)`,
    [randomUUID(), variantId, adminId, delta, reference],
  )
}

async function saveVariant(
  connection: PoolConnection,
  productId: string,
  adminId: string,
  variant: AdminVariantInput,
  existingById: Map<string, VariantRow>,
): Promise<string> {
  if (!variant.id || !existingById.has(variant.id)) {
    if (variant.id) throw new ProductAdminError('invalid', 'A variant does not belong to this product.', 400)
    const id = randomUUID()
    await connection.execute(
      `INSERT INTO product_variants
       (id, product_id, title, sku, price_paise, compare_at_paise, stock_quantity, is_active, options_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, productId, variant.title, variant.sku, variant.pricePaise, variant.compareAtPaise,
        variant.stockQuantity, variant.isActive ? 1 : 0, JSON.stringify(variant.options)],
    )
    await writeStockMovement(connection, id, adminId, variant.stockQuantity, 'initial stock')
    return id
  }

  const old = existingById.get(variant.id)!
  const oldStock = Number(old.stock_quantity)
  const [reservationRows] = await connection.execute<Array<RowDataPacket & { quantity: number | string }>>(
    `SELECT COALESCE(SUM(quantity), 0) AS quantity FROM inventory_reservations
     WHERE variant_id = ? AND status = 'reserved' AND expires_at > CURRENT_TIMESTAMP(3)`,
    [variant.id],
  )
  const activeReserved = Number(reservationRows[0]?.quantity ?? 0)
  if (variant.stockQuantity < activeReserved) {
    throw new ProductAdminError('conflict', 'Stock cannot be lowered below quantities reserved at checkout.', 409)
  }
  await connection.execute(
    `UPDATE product_variants SET title = ?, sku = ?, price_paise = ?, compare_at_paise = ?,
       stock_quantity = ?, is_active = ?, options_json = ? WHERE id = ? AND product_id = ?`,
    [variant.title, variant.sku, variant.pricePaise, variant.compareAtPaise, variant.stockQuantity,
      variant.isActive ? 1 : 0, JSON.stringify(variant.options), variant.id, productId],
  )
  await writeStockMovement(connection, variant.id, adminId, variant.stockQuantity - oldStock, 'admin stock adjustment')
  return variant.id
}

async function synchronizeFeaturedProduct(
  connection: PoolConnection,
  productId: string,
  isFeatured: boolean,
  adminId: string,
): Promise<void> {
  const [rows] = await connection.execute<Array<RowDataPacket & { payload_json: string }>>(
    'SELECT payload_json FROM content_records WHERE content_key = ? FOR UPDATE',
    ['homepage'],
  )
  if (!rows[0]) return
  let payload: unknown
  try {
    payload = JSON.parse(rows[0].payload_json)
  } catch {
    throw new ProductAdminError('conflict', 'Homepage content must be repaired before changing featured products.', 409)
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return
  const content = payload as Record<string, unknown>
  if (!Array.isArray(content.featuredProductIds)) return
  const current = content.featuredProductIds.filter((id): id is string => typeof id === 'string')
  const next = isFeatured
    ? current.includes(productId) ? current : [...current, productId]
    : current.filter((id) => id !== productId)
  if (next.length > 20) throw new ProductAdminError('conflict', 'The homepage can feature at most 20 products.', 409)
  if (next.length === current.length && next.every((id, index) => id === current[index])) return
  content.featuredProductIds = next
  await connection.execute(
    `UPDATE content_records SET payload_json = ?, revision = revision + 1, updated_by = ?
     WHERE content_key = 'homepage'`,
    [JSON.stringify(content), adminId],
  )
}

async function writeProduct(
  connection: PoolConnection,
  productId: string,
  adminId: string,
  input: AdminProductInput,
  isNew: boolean,
): Promise<void> {
  const legacyCover = input.images === undefined && input.coverProvided ? await resolveMedia(connection, input) : undefined
  const submittedGallery = input.images === undefined ? undefined : await resolveGalleryImages(connection, input.images)
  if (!isNew) await lockExistingGalleryMedia(connection, productId)
  let existingGallery: ProductGalleryItem[] = []
  if (!isNew) {
    const [rows] = await connection.execute<ProductRow[]>(
      'SELECT * FROM products WHERE id = ? FOR UPDATE',
      [productId],
    )
    if (!rows[0]) throw new ProductAdminError('not_found', 'The product was not found.', 404)
    existingGallery = await readProductGallery(connection, productId)
    if (!input.coverProvided && existingGallery.length === 0 && rows[0].media_id && rows[0].image_url) {
      existingGallery = [{
        mediaId: rows[0].media_id,
        url: rows[0].image_url,
        altText: rows[0].image_alt ?? '',
      }]
    }
  }
  const resolvedLegacyCover = legacyCover?.id && legacyCover.url
    ? { mediaId: legacyCover.id, url: legacyCover.url, altText: legacyCover.alt ?? '' }
    : legacyCover === undefined ? undefined : null
  const gallery = mergeProductGallery(submittedGallery, existingGallery, resolvedLegacyCover)
  const firstImage = gallery[0]
  const isPublished = input.status === 'published' ? 1 : 0
  const image = firstImage
    ? { id: firstImage.mediaId, url: firstImage.url, alt: firstImage.altText }
    : { id: null, url: null, alt: null }
  if (isNew) {
    await connection.execute(
      `INSERT INTO products
       (id, handle, title, category, subtitle, badge, description, vendor, status, media_id, image_url, image_alt, specs_json, featured, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 1 THEN CURRENT_TIMESTAMP(3) ELSE NULL END)`,
      [productId, input.handle, input.title, input.category, input.subtitle, input.badge, input.description,
        input.vendor, input.status, image.id, image.url, image.alt, JSON.stringify(input.specs), input.featured ? 1 : 0, isPublished],
    )
  } else {
    await connection.execute(
      `UPDATE products SET handle = ?, title = ?, category = ?, subtitle = ?, badge = ?, description = ?,
       vendor = ?, status = ?, media_id = ?, image_url = ?, image_alt = ?, specs_json = ?, featured = ?,
       published_at = CASE WHEN ? = 1 THEN COALESCE(published_at, CURRENT_TIMESTAMP(3)) ELSE NULL END
       WHERE id = ?`,
      [input.handle, input.title, input.category, input.subtitle, input.badge, input.description, input.vendor,
        input.status, image.id, image.url, image.alt, JSON.stringify(input.specs), input.featured ? 1 : 0,
        isPublished, productId],
    )
  }
  await persistProductGallery(connection, productId, gallery)

  const [variantRows] = await connection.execute<VariantRow[]>(
    `SELECT v.id, v.title, v.sku, v.price_paise, v.compare_at_paise, v.stock_quantity, v.is_active, v.options_json,
       COALESCE((SELECT SUM(r.quantity) FROM inventory_reservations r
         WHERE r.variant_id = v.id AND r.status = 'reserved' AND r.expires_at > CURRENT_TIMESTAMP(3)), 0) AS reserved_quantity
     FROM product_variants v WHERE v.product_id = ? FOR UPDATE`,
    [productId],
  )
  const existingById = new Map(variantRows.map((variant) => [variant.id, variant]))
  const submittedIds = new Set(input.variants.flatMap((variant) => variant.id ? [variant.id] : []))
  for (const existing of variantRows) {
    if (submittedIds.has(existing.id)) continue
    if (Number(existing.reserved_quantity) > 0) {
      throw new ProductAdminError('conflict', 'A variant with an active checkout reservation cannot be removed.', 409)
    }
    await connection.execute('UPDATE product_variants SET is_active = 0 WHERE id = ?', [existing.id])
  }
  for (const variant of input.variants) await saveVariant(connection, productId, adminId, variant, existingById)
  await synchronizeFeaturedProduct(connection, productId, input.featured, adminId)
}

export async function createProduct(pool: Pool, adminId: string, rawInput: unknown): Promise<string> {
  const input = validateAdminProductInput(rawInput)
  const productId = randomUUID()
  try {
    await transaction(pool, async (connection) => {
      await writeProduct(connection, productId, adminId, input, true)
      await connection.execute(
        `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
         VALUES (?, ?, 'product_created', 'product', ?, ?)`,
        [randomUUID(), adminId, productId, JSON.stringify({ handle: input.handle, status: input.status })],
      )
    })
  } catch (error) {
    if (isDuplicate(error)) throw new ProductAdminError('conflict', 'A product or SKU already uses those details.', 409)
    throw error
  }
  return productId
}

export async function updateProduct(pool: Pool, adminId: string, productId: string, rawInput: unknown): Promise<void> {
  const input = validateAdminProductInput(rawInput)
  try {
    await transaction(pool, async (connection) => {
      await writeProduct(connection, productId, adminId, input, false)
      await connection.execute(
        `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
         VALUES (?, ?, 'product_updated', 'product', ?, ?)`,
        [randomUUID(), adminId, productId, JSON.stringify({ handle: input.handle, status: input.status, variants: input.variants.length })],
      )
    })
  } catch (error) {
    if (isDuplicate(error)) throw new ProductAdminError('conflict', 'A product or SKU already uses those details.', 409)
    throw error
  }
}

function isDuplicate(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505'
}

export async function getAdminProduct(pool: Pool, productId: string) {
  const [products] = await pool.execute<ProductRow[]>('SELECT * FROM products WHERE id = ? LIMIT 1', [productId])
  const product = products[0]
  if (!product) return null
  const [variants] = await pool.execute<VariantRow[]>(
    `SELECT v.id, v.title, v.sku, v.price_paise, v.compare_at_paise, v.stock_quantity, v.is_active, v.options_json,
       COALESCE((SELECT SUM(r.quantity) FROM inventory_reservations r
         WHERE r.variant_id = v.id AND r.status = 'reserved' AND r.expires_at > CURRENT_TIMESTAMP(3)), 0) AS reserved_quantity
     FROM product_variants v WHERE v.product_id = ? ORDER BY v.created_at`,
    [productId],
  )
  const [images] = await pool.execute<Array<RowDataPacket & {
    media_id: string
    public_url: string
    alt_text: string
    position: number | string
    width: number | string | null
    height: number | string | null
  }>>(
    `SELECT pi.media_id, pi.alt_text, pi.position, m.public_url, m.width, m.height
     FROM product_images pi JOIN media m ON m.id = pi.media_id
     WHERE pi.product_id = ? ORDER BY pi.position`,
    [productId],
  )
  return mapAdminProduct(product, variants, images)
}

function mapAdminProduct(product: ProductRow, variants: VariantRow[], images: Array<RowDataPacket & { media_id: string; public_url: string; alt_text: string; position: number | string; width: number | string | null; height: number | string | null }>) {
  const gallery = images.length ? images.map((image) => ({
    mediaId: image.media_id,
    url: image.public_url,
    altText: image.alt_text,
    width: image.width === null ? null : Number(image.width),
    height: image.height === null ? null : Number(image.height),
    position: Number(image.position),
  })) : product.media_id && product.image_url ? [{
    mediaId: product.media_id,
    url: product.image_url,
    altText: product.image_alt ?? '',
    width: null,
    height: null,
    position: 0,
  }] : []
  return {
    id: product.id,
    handle: product.handle,
    title: product.title,
    category: product.category,
    subtitle: product.subtitle,
    badge: product.badge,
    description: product.description,
    vendor: product.vendor,
    status: product.status,
    mediaId: product.media_id,
    imageUrl: product.image_url,
    imageAlt: product.image_alt,
    images: gallery,
    specs: JSON.parse(product.specs_json || '{}') as AdminProductInput['specs'],
    featured: Boolean(product.featured),
    variants: variants.map((variant) => ({
      id: variant.id,
      title: variant.title,
      sku: variant.sku,
      pricePaise: Number(variant.price_paise),
      compareAtPaise: variant.compare_at_paise === null ? null : Number(variant.compare_at_paise),
      stockQuantity: Number(variant.stock_quantity),
      reservedQuantity: Number(variant.reserved_quantity),
      isActive: Boolean(variant.is_active),
      options: JSON.parse(variant.options_json || '{}') as Record<string, string>,
    })),
  }
}

export async function listAdminProducts(pool: Pool, after?: string | null) {
  const offset = (() => {
    if (!after) return 0
    const parsed = Number(Buffer.from(after, 'base64url').toString('utf8'))
    return Number.isSafeInteger(parsed) && parsed >= 0 && parsed < 100_000 ? parsed : 0
  })()
  const [ids] = await pool.execute<Array<RowDataPacket & { id: string }>>(
    'SELECT id FROM products ORDER BY updated_at DESC, id LIMIT 101 OFFSET ?',
    [offset],
  )
  const hasNextPage = ids.length > 100
  const pageIds = ids.slice(0, 100).map((row) => row.id)
  if (!pageIds.length) return { products: [], pageInfo: { hasNextPage: false, endCursor: null } }
  const placeholders = pageIds.map(() => '?').join(', ')
  const [[products], [variants], [images]] = await Promise.all([
    pool.execute<ProductRow[]>(`SELECT * FROM products WHERE id IN (${placeholders})`, pageIds),
    pool.execute<Array<VariantRow & { product_id: string }>>(
      `SELECT v.product_id, v.id, v.title, v.sku, v.price_paise, v.compare_at_paise, v.stock_quantity, v.is_active, v.options_json,
        COALESCE((SELECT SUM(r.quantity) FROM inventory_reservations r
          WHERE r.variant_id = v.id AND r.status = 'reserved' AND r.expires_at > CURRENT_TIMESTAMP(3)), 0) AS reserved_quantity
       FROM product_variants v WHERE v.product_id IN (${placeholders}) ORDER BY v.created_at`, pageIds),
    pool.execute<Array<RowDataPacket & { product_id: string; media_id: string; public_url: string; alt_text: string; position: number | string; width: number | string | null; height: number | string | null }>>(
      `SELECT pi.product_id, pi.media_id, pi.alt_text, pi.position, m.public_url, m.width, m.height
       FROM product_images pi JOIN media m ON m.id = pi.media_id
       WHERE pi.product_id IN (${placeholders}) ORDER BY pi.position`, pageIds),
  ])
  const byId = new Map(products.map((product) => [product.id, product]))
  const mappedProducts = pageIds.flatMap((id) => {
    const product = byId.get(id)
    return product ? [mapAdminProduct(product, variants.filter((variant) => variant.product_id === id), images.filter((image) => image.product_id === id))] : []
  })
  return {
    products: mappedProducts,
    pageInfo: {
      hasNextPage,
      endCursor: hasNextPage ? Buffer.from(String(offset + 100)).toString('base64url') : null,
    },
  }
}
