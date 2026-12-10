import { createHash } from 'node:crypto'
import { lstat, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'
import type { ProductImageDerivatives, ProductImageDerivativeKind } from '../media/imageProcessing.js'
import type { MediaObjectStorage } from '../media/objectStorage.js'
import { optimizeProductImage } from '../media/imageProcessing.js'
import { productImageDerivativeKey, PRODUCT_IMAGE_PIPELINE_VERSION, writeImmutableUpload } from './imageStorage.js'
import { catalogueManifest, type CatalogueProductDefinition, type CatalogueVariantDefinition } from './manifest.js'
import { reviewedImageManifest, type ReviewedProductImage } from './imageManifest.js'

const IMPORT_NAMESPACE = 'mausam-artwork-products-v1'
const IMAGE_DERIVATIVE_KINDS = ['canonical', 'card', 'thumbnail'] as const

interface LedgerRow extends RowDataPacket {
  id: string
  product_id: string
  manifest_sha256: string
  source_images_sha256: string
  pipeline_version: string
}

interface DatabaseNameRow extends RowDataPacket {
  database_name: string | null
}

interface ImageSource {
  definition: ReviewedProductImage
  sourceBytes: Buffer
  sourceSha256: string
}

interface PreparedDerivative {
  id: string
  kind: ProductImageDerivativeKind
  storageKey: string
  publicUrl: string
  width: number
  height: number
  byteSize: number
  sha256: string
  buffer: Buffer
}

interface PreparedImage {
  mediaId: string
  altText: string
  position: number
  canonical: PreparedDerivative
  derivatives: PreparedDerivative[]
}

export interface ImportIssue {
  sourceKey: string
  code: string
  message: string
}

export interface ImportReport {
  dryRun: boolean
  databaseVerified: boolean
  totalProducts: number
  totalVariants: number
  acceptedImageCount: number
  excludedImageCount: number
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
  sourceImageBytes: number
  optimizedImageBytes: number
  plannedHandles: Array<{ sourceKey: string; handle: string }>
  importedHandles: Array<{ sourceKey: string; handle: string }>
  orphanStorageKeys: string[]
  missingStorageKeys: string[]
  unresolvedStorageKeys: string[]
  issues: ImportIssue[]
}

export interface CatalogueImportOptions {
  pool: Pool
  uploadsDir: string
  sourceDir: string
  apply: boolean
  expectedDatabase?: string
  products?: readonly CatalogueProductDefinition[]
  images?: readonly ReviewedProductImage[]
  optimizeImage?: typeof optimizeProductImage
  writeUpload?: typeof writeImmutableUpload
  mediaStorage?: MediaObjectStorage
}

function sha256(value: Buffer | string): string {
  return createHash('sha256').update(value).digest('hex')
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const object = value as Record<string, unknown>
  return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(object[key])}`).join(',')}}`
}

function deterministicUuid(value: string): string {
  const bytes = createHash('sha256').update(`mausam-artwork\0${value}`).digest().subarray(0, 16)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x80 // UUIDv8: application-defined SHA-256 name identifier.
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function catalogueProductHandle(sourceKey: string): string {
  const slug = sourceKey.trim().toLowerCase().replace(/[^a-z\d]+/g, '-').replace(/^-|-$/g, '') || 'product'
  return `mausam-${slug}`.slice(0, 180).replace(/-+$/g, '')
}

export function catalogueFallbackHandle(handle: string): string {
  const suffix = '-catalogue'
  const prefix = handle.slice(0, 180 - suffix.length).replace(/-+$/g, '')
  return `${prefix}${suffix}`
}

export function catalogueProductId(sourceKey: string): string {
  return deterministicUuid(`product:${sourceKey}`)
}

function catalogueVariantId(sourceKey: string): string {
  return deterministicUuid(`variant:${sourceKey}`)
}

function mediaIdFor(sourceSha256: string): string {
  return deterministicUuid(`media:${PRODUCT_IMAGE_PIPELINE_VERSION}:${sourceSha256}`)
}

function rows<T extends RowDataPacket>(result: unknown): T[] {
  return Array.isArray(result) ? result as T[] : []
}

function issue(report: ImportReport, sourceKey: string, code: string, message: string): void {
  report.issues.push({ sourceKey, code, message })
}

function safeCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(error.code)) {
    return error.code
  }
  return 'IMPORT_ERROR'
}

function validateDefinitions(
  products: readonly CatalogueProductDefinition[],
  images: readonly ReviewedProductImage[],
  allProducts: readonly CatalogueProductDefinition[] = products,
): Map<string, ReviewedProductImage[]> {
  const keys = new Set<string>()
  const allKeys = new Set(allProducts.map((product) => product.sourceKey))
  const variants = new Set<string>()
  for (const product of products) {
    if (!product.sourceKey || product.sourceKey.length > 191 || keys.has(product.sourceKey) || !allKeys.has(product.sourceKey)) {
      throw new TypeError('The product manifest has an invalid or duplicate source key.')
    }
    keys.add(product.sourceKey)
    if (!Array.isArray(product.variants) || product.variants.length < 1 || product.variants.length > 20) {
      throw new TypeError(`The variant list is invalid for ${product.sourceKey}.`)
    }
    for (const variant of product.variants) {
      if (!variant.sourceKey || variants.has(variant.sourceKey) || !Number.isSafeInteger(variant.pricePaise) ||
        variant.pricePaise < 1 || variant.pricePaise > 100_000_000_000 || variant.currency !== 'INR' || variant.stockQuantity !== 0) {
        throw new TypeError(`The variant manifest is invalid for ${product.sourceKey}.`)
      }
      variants.add(variant.sourceKey)
    }
  }

  const byProduct = new Map<string, ReviewedProductImage[]>()
  const sourcePaths = new Set<string>()
  for (const image of images) {
    if (image.disposition !== 'include') continue
    if (!image.productSourceKey || !allKeys.has(image.productSourceKey) || !image.altText ||
      !Number.isSafeInteger(image.position) || Number(image.position) < 0 || sourcePaths.has(image.relativePath)) {
      throw new TypeError('The reviewed image manifest is invalid.')
    }
    sourcePaths.add(image.relativePath)
    const productImages = byProduct.get(image.productSourceKey) ?? []
    productImages.push(image)
    byProduct.set(image.productSourceKey, productImages)
  }
  for (const productImages of byProduct.values()) {
    productImages.sort((left, right) => Number(left.position) - Number(right.position))
    if (productImages.some((image, index) => image.position !== index || image.isCover !== (index === 0))) {
      throw new TypeError('A reviewed product gallery has a missing position or cover image.')
    }
  }
  return new Map([...byProduct].filter(([sourceKey]) => keys.has(sourceKey)))
}

function isWithin(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate)
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
}

async function readSourceImage(sourceRoot: string, image: ReviewedProductImage): Promise<ImageSource> {
  const relative = image.relativePath
  if (!relative || relative.includes('\\') || relative.includes('\0') || path.posix.isAbsolute(relative) ||
    relative.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new TypeError('Source image path is unsafe.')
  }
  const destination = path.resolve(sourceRoot, ...relative.split('/'))
  if (!isWithin(sourceRoot, destination) || destination === sourceRoot) throw new TypeError('Source image path escapes the source folder.')
  const info = await lstat(destination)
  if (!info.isFile() || info.isSymbolicLink()) throw new TypeError('Source image must be a regular file.')
  const realFile = await realpath(destination)
  if (!isWithin(sourceRoot, realFile)) throw new TypeError('Source image resolves outside the source folder.')
  const sourceBytes = await readFile(realFile)
  const sourceSha256 = sha256(sourceBytes)
  if (sourceSha256 !== image.sha256) throw new SourceChangedError()
  return { definition: image, sourceBytes, sourceSha256 }
}

class SourceChangedError extends Error {
  constructor() {
    super('Source image bytes do not match the reviewed manifest.')
    this.name = 'SourceChangedError'
  }
}

function productManifestHash(product: CatalogueProductDefinition): string {
  return sha256(stableStringify(product))
}

function imageManifestHash(images: readonly ImageSource[]): string {
  const value = images.map(({ definition, sourceSha256 }) => ({
    relativePath: definition.relativePath,
    sha256: sourceSha256,
    altText: definition.altText,
    position: definition.position,
    isCover: definition.isCover,
  }))
  return sha256(stableStringify(value))
}

function validateDerivative(derivative: ProductImageDerivatives['canonical']): void {
  if (!Buffer.isBuffer(derivative.buffer) || derivative.buffer.length === 0 ||
    derivative.mimeType !== 'image/webp' || !Number.isSafeInteger(derivative.width) || derivative.width < 1 ||
    !Number.isSafeInteger(derivative.height) || derivative.height < 1 ||
    derivative.byteSize !== derivative.buffer.byteLength || sha256(derivative.buffer) !== derivative.sha256) {
    throw new TypeError('The image optimizer returned invalid derivative data.')
  }
}

async function prepareImages(
  sources: readonly ImageSource[],
  optimizeImage: typeof optimizeProductImage,
  mediaStorage?: MediaObjectStorage,
): Promise<PreparedImage[]> {
  const prepared: PreparedImage[] = []
  for (const source of sources) {
    const optimized = await optimizeImage(source.sourceBytes)
    const derivatives = IMAGE_DERIVATIVE_KINDS.map((kind) => optimized[kind])
    for (const derivative of derivatives) validateDerivative(derivative)
    const mediaId = mediaIdFor(source.sourceSha256)
    const preparedDerivatives = derivatives.map((derivative) => {
      const storageKey = productImageDerivativeKey(mediaId, derivative.sha256)
      return {
        id: deterministicUuid(`derivative:${mediaId}:${derivative.kind}`),
        kind: derivative.kind,
        storageKey,
        publicUrl: mediaStorage?.publicUrl(storageKey) ?? `/uploads/${storageKey}`,
        width: derivative.width,
        height: derivative.height,
        byteSize: derivative.byteSize,
        sha256: derivative.sha256,
        buffer: derivative.buffer,
      }
    })
    const canonical = preparedDerivatives[0]
    if (!canonical) throw new TypeError('The canonical image derivative is missing.')
    prepared.push({
      mediaId,
      altText: source.definition.altText ?? '',
      position: source.definition.position ?? 0,
      canonical,
      derivatives: preparedDerivatives,
    })
  }
  return prepared
}

function ledgerMatches(
  ledger: LedgerRow | null,
  manifestHash: string,
  imagesHash: string,
  productId: string,
): boolean {
  return Boolean(ledger && ledger.product_id === productId && ledger.manifest_sha256 === manifestHash &&
    ledger.source_images_sha256 === imagesHash && ledger.pipeline_version === PRODUCT_IMAGE_PIPELINE_VERSION)
}

function outputKeys(images: readonly PreparedImage[]): string[] {
  return [...new Set(images.flatMap((image) => image.derivatives.map((derivative) => derivative.storageKey)))].sort()
}

function pathIsWithin(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate)
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
}

async function isContainedRegularUpload(root: string, key: string): Promise<boolean> {
  if (!key || key.includes('\\') || key.includes('\0') || key.startsWith('/')) {
    throw new TypeError('Upload key is not a safe relative path.')
  }
  const segments = key.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    throw new TypeError('Upload key contains an unsafe path segment.')
  }
  const absoluteRoot = path.resolve(root)
  const destination = path.resolve(absoluteRoot, ...segments)
  if (!pathIsWithin(absoluteRoot, destination) || destination === absoluteRoot) {
    throw new TypeError('Upload path escapes the configured root.')
  }

  let realRoot: string
  try {
    realRoot = await realpath(absoluteRoot)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
  let realParent: string
  try {
    realParent = await realpath(path.dirname(destination))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
  if (!pathIsWithin(realRoot, realParent)) throw new TypeError('Upload path resolves outside the configured root.')

  try {
    const metadata = await lstat(destination)
    return metadata.isFile() && !metadata.isSymbolicLink()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

async function readContainedUpload(root: string, key: string): Promise<Buffer | null> {
  if (!await isContainedRegularUpload(root, key)) return null
  const absoluteRoot = path.resolve(root)
  const destination = path.resolve(absoluteRoot, ...key.split('/'))
  const [realRoot, realFile] = await Promise.all([realpath(absoluteRoot), realpath(destination)])
  if (!pathIsWithin(realRoot, realFile)) throw new TypeError('Upload file resolves outside the configured root.')
  const metadata = await lstat(realFile)
  if (!metadata.isFile() || metadata.isSymbolicLink()) throw new TypeError('Upload file is not a regular file.')
  return readFile(realFile)
}

async function verifyLedgerUploadFiles(
  root: string,
  images: readonly PreparedImage[],
  apply: boolean,
  writeUpload: typeof writeImmutableUpload,
  mediaStorage?: MediaObjectStorage,
): Promise<{ conflictKey?: string; failedKey?: string; missingKeys: string[]; repairedFiles: number }> {
  const missingKeys: string[] = []
  let repairedFiles = 0
  const derivatives = new Map<string, PreparedDerivative>()
  for (const image of images) {
    for (const derivative of image.derivatives) derivatives.set(derivative.storageKey, derivative)
  }

  for (const derivative of derivatives.values()) {
    let stored = mediaStorage
      ? await mediaStorage.download(derivative.storageKey)
      : await readContainedUpload(root, derivative.storageKey)
    if (stored && !stored.equals(derivative.buffer)) return { conflictKey: derivative.storageKey, missingKeys, repairedFiles }
    if (stored) continue
    if (!apply) {
      missingKeys.push(derivative.storageKey)
      continue
    }

    try {
      if (mediaStorage) await mediaStorage.uploadImmutable(derivative.storageKey, derivative.buffer, 'image/webp')
      else await writeUpload(root, derivative.storageKey, derivative.buffer)
      stored = mediaStorage
        ? await mediaStorage.download(derivative.storageKey)
        : await readContainedUpload(root, derivative.storageKey)
    } catch {
      // A concurrent immutable write may have won; inspect it without replacing it.
      try {
        stored = mediaStorage
          ? await mediaStorage.download(derivative.storageKey)
          : await readContainedUpload(root, derivative.storageKey)
      } catch {
        return { failedKey: derivative.storageKey, missingKeys, repairedFiles }
      }
      if (!stored) return { failedKey: derivative.storageKey, missingKeys, repairedFiles }
    }

    if (!stored) return { failedKey: derivative.storageKey, missingKeys, repairedFiles }
    if (!stored.equals(derivative.buffer)) return { conflictKey: derivative.storageKey, missingKeys, repairedFiles }
    repairedFiles++
  }
  return { missingKeys, repairedFiles }
}

async function collectOrphans(pool: Pool, uploadsDir: string, keys: readonly string[], mediaStorage?: MediaObjectStorage): Promise<string[]> {
  if (!keys.length) return []
  const placeholders = keys.map(() => '?').join(', ')
  const [mediaResult] = await pool.execute<Array<RowDataPacket & { storage_key: string }>>(
    `SELECT storage_key FROM media WHERE storage_key IN (${placeholders})`, [...keys],
  )
  const [derivativeResult] = await pool.execute<Array<RowDataPacket & { storage_key: string }>>(
    `SELECT storage_key FROM media_derivatives WHERE storage_key IN (${placeholders})`, [...keys],
  )
  const referenced = new Set([...rows<RowDataPacket & { storage_key: string }>(mediaResult), ...rows<RowDataPacket & { storage_key: string }>(derivativeResult)].map((row) => row.storage_key))
  const unreferenced = keys.filter((key) => !referenced.has(key))
  const existing = await Promise.all(unreferenced.map(async (key) => {
    const present = mediaStorage ? await mediaStorage.download(key) !== null : await isContainedRegularUpload(uploadsDir, key)
    return present ? key : null
  }))
  return existing.filter((key): key is string => key !== null)
}

async function ensureMediaRows(connection: PoolConnection, image: PreparedImage): Promise<void> {
  const canonical = image.canonical
  const [mediaResult] = await connection.execute<Array<RowDataPacket & {
    id: string; storage_key: string; public_url: string; mime_type: string; width: number | string | null;
    height: number | string | null; byte_size: number | string;
  }>>(
    `SELECT id, storage_key, public_url, mime_type, width, height, byte_size
     FROM media WHERE id = ? OR storage_key = ? FOR UPDATE`,
    [image.mediaId, canonical.storageKey],
  )
  const existingMedia = rows<RowDataPacket & {
    id: string; storage_key: string; public_url: string; mime_type: string; width: number | string | null;
    height: number | string | null; byte_size: number | string;
  }>(mediaResult)
  if (existingMedia.length) {
    const existing = existingMedia[0]
    if (!existing || existing.id !== image.mediaId || existing.storage_key !== canonical.storageKey ||
      existing.public_url !== canonical.publicUrl || existing.mime_type !== 'image/webp' ||
      Number(existing.width) !== canonical.width || Number(existing.height) !== canonical.height ||
      Number(existing.byte_size) !== canonical.byteSize) {
      throw new TypeError('Existing media metadata conflicts with the reviewed source image.')
    }
  } else {
    await connection.execute(
      `INSERT INTO media (id, storage_key, public_url, mime_type, alt_text, width, height, byte_size, is_bundled, uploaded_by)
       VALUES (?, ?, ?, 'image/webp', ?, ?, ?, ?, 0, NULL)`,
      [image.mediaId, canonical.storageKey, canonical.publicUrl, image.altText, canonical.width, canonical.height, canonical.byteSize],
    )
  }

  for (const derivative of image.derivatives) {
    const [derivativeResult] = await connection.execute<Array<RowDataPacket & {
      id: string; storage_key: string; public_url: string; mime_type: string; width: number | string;
      height: number | string; byte_size: number | string; sha256: string;
    }>>(
      `SELECT id, storage_key, public_url, mime_type, width, height, byte_size, sha256
       FROM media_derivatives WHERE media_id = ? AND derivative_kind = ? FOR UPDATE`,
      [image.mediaId, derivative.kind],
    )
    const existing = rows<RowDataPacket & {
      id: string; storage_key: string; public_url: string; mime_type: string; width: number | string;
      height: number | string; byte_size: number | string; sha256: string;
    }>(derivativeResult)[0]
    if (existing) {
      if (existing.id !== derivative.id || existing.storage_key !== derivative.storageKey ||
        existing.public_url !== derivative.publicUrl || existing.mime_type !== 'image/webp' ||
        Number(existing.width) !== derivative.width || Number(existing.height) !== derivative.height ||
        Number(existing.byte_size) !== derivative.byteSize || existing.sha256 !== derivative.sha256) {
        throw new TypeError('Existing image derivative metadata conflicts with the optimized source.')
      }
    } else {
      await connection.execute(
        `INSERT INTO media_derivatives
         (id, media_id, derivative_kind, storage_key, public_url, mime_type, width, height, byte_size, sha256)
         VALUES (?, ?, ?, ?, ?, 'image/webp', ?, ?, ?, ?)`,
        [derivative.id, image.mediaId, derivative.kind, derivative.storageKey, derivative.publicUrl,
          derivative.width, derivative.height, derivative.byteSize, derivative.sha256],
      )
    }
  }
}

async function insertProductRows(
  connection: PoolConnection,
  product: CatalogueProductDefinition,
  handle: string,
  productId: string,
  manifestHash: string,
  imagesHash: string,
  images: readonly PreparedImage[],
): Promise<void> {
  for (const image of images) await ensureMediaRows(connection, image)
  const cover = images[0]
  await connection.execute(
    `INSERT INTO products
     (id, handle, title, category, subtitle, badge, description, vendor, status, media_id, image_url, image_alt,
      specs_json, featured, published_at)
     VALUES (?, ?, ?, ?, '', NULL, ?, 'Mausam Artwork', 'draft', ?, ?, ?, '{}', 0, NULL)`,
    [productId, handle, product.title, product.category, product.description,
      cover?.mediaId ?? null, cover?.canonical.publicUrl ?? null, cover?.altText ?? null],
  )

  for (const variant of product.variants) await insertVariant(connection, productId, variant)
  for (const image of images) {
    await connection.execute(
      `INSERT INTO product_images (id, product_id, media_id, position, alt_text) VALUES (?, ?, ?, ?, ?)`,
      [deterministicUuid(`product-image:${product.sourceKey}:${image.position}:${image.mediaId}`), productId, image.mediaId, image.position, image.altText],
    )
  }
  await connection.execute(
    `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
     VALUES (?, NULL, 'product_catalogue_imported', 'product', ?, ?)`,
    [deterministicUuid(`catalogue-audit:${product.sourceKey}`), productId, JSON.stringify({
      sourceKey: product.sourceKey,
      manifestSha256: manifestHash,
      sourceImagesSha256: imagesHash,
      galleryImages: images.length,
      variants: product.variants.length,
      status: 'draft',
    })],
  )
  await connection.execute(
    `INSERT INTO catalogue_imports
     (id, namespace, source_key, product_id, manifest_sha256, source_images_sha256, pipeline_version, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3))`,
    [deterministicUuid(`catalogue-ledger:${IMPORT_NAMESPACE}:${product.sourceKey}`), IMPORT_NAMESPACE,
      product.sourceKey, productId, manifestHash, imagesHash, PRODUCT_IMAGE_PIPELINE_VERSION],
  )
}

async function insertVariant(connection: PoolConnection, productId: string, variant: CatalogueVariantDefinition): Promise<void> {
  await connection.execute(
    `INSERT INTO product_variants
     (id, product_id, title, sku, price_paise, compare_at_paise, stock_quantity, is_active, options_json)
     VALUES (?, ?, ?, NULL, ?, NULL, 0, 1, ?)`,
    [catalogueVariantId(variant.sourceKey), productId, variant.title, variant.pricePaise, JSON.stringify(variant.options)],
  )
}

async function findOccupiedProductHandles(pool: Pool, handles: readonly string[]): Promise<Set<string>> {
  const placeholders = handles.map(() => '?').join(', ')
  const [result] = await pool.execute<Array<RowDataPacket & { handle: string }>>(
    `SELECT handle FROM products WHERE handle IN (${placeholders})`, [...handles],
  )
  return new Set(rows<RowDataPacket & { handle: string }>(result).map((row) => row.handle))
}

function availableProductHandle(baseHandle: string, occupied: ReadonlySet<string>): string | null {
  if (!occupied.has(baseHandle)) return baseHandle
  const fallbackHandle = catalogueFallbackHandle(baseHandle)
  return occupied.has(fallbackHandle) ? null : fallbackHandle
}

async function findLedgerTable(pool: Pool): Promise<boolean> {
  const [result] = await pool.execute<Array<RowDataPacket & { present: number | string }>>(
    `SELECT COUNT(*) AS present FROM information_schema.tables
     WHERE table_schema = current_schema() AND table_name = 'catalogue_imports'`,
  )
  return Number(rows<RowDataPacket & { present: number | string }>(result)[0]?.present ?? 0) > 0
}

async function readConnectedDatabase(pool: Pool): Promise<string> {
  const [result] = await pool.execute<DatabaseNameRow[]>('SELECT current_database() AS database_name')
  const name = rows<DatabaseNameRow>(result)[0]?.database_name
  if (typeof name !== 'string' || !name) throw new Error('The database connection did not select a database.')
  return name
}

function createReport(products: readonly CatalogueProductDefinition[], images: readonly ReviewedProductImage[], dryRun: boolean): ImportReport {
  return {
    dryRun,
    databaseVerified: false,
    totalProducts: products.length,
    totalVariants: products.reduce((total, product) => total + product.variants.length, 0),
    acceptedImageCount: images.filter((image) => image.disposition === 'include').length,
    excludedImageCount: images.filter((image) => image.disposition === 'exclude').length,
    plannedProducts: 0,
    plannedVariants: 0,
    importedProducts: 0,
    importedVariants: 0,
    importedImages: 0,
    skippedProducts: 0,
    conflictProducts: 0,
    failedProducts: 0,
    recoveredProducts: 0,
    repairedFiles: 0,
    sourceImageBytes: 0,
    optimizedImageBytes: 0,
    plannedHandles: [],
    importedHandles: [],
    orphanStorageKeys: [],
    missingStorageKeys: [],
    unresolvedStorageKeys: [],
    issues: [],
  }
}

export async function runCatalogueImport({
  pool,
  uploadsDir,
  sourceDir,
  apply,
  expectedDatabase,
  products = catalogueManifest,
  images = reviewedImageManifest,
  optimizeImage = optimizeProductImage,
  writeUpload = writeImmutableUpload,
  mediaStorage,
}: CatalogueImportOptions): Promise<ImportReport> {
  if (!path.isAbsolute(uploadsDir) || !path.isAbsolute(sourceDir)) throw new TypeError('Source and upload paths must be absolute.')
  const allProducts = images === reviewedImageManifest ? catalogueManifest : products
  const imagesByProduct = validateDefinitions(products, images, allProducts)
  const report = createReport(products, images, !apply)
  const connectedDatabase = await readConnectedDatabase(pool)
  report.databaseVerified = true
  if (apply && (!expectedDatabase || expectedDatabase !== connectedDatabase)) {
    throw new Error('Refusing to apply: the expected database name does not exactly match the connected database name.')
  }
  const ledgerTableExists = await findLedgerTable(pool)
  if (apply && !ledgerTableExists) {
    throw new Error('The catalogue import schema is not installed. Run the approved additive migration before applying products.')
  }

  let lockConnection: PoolConnection | null = null
  let lockHeld = false
  if (apply) {
    lockConnection = await pool.getConnection()
    try {
      const [lockResult] = await lockConnection.execute<Array<RowDataPacket & { acquired: boolean }>>(
        'SELECT pg_try_advisory_lock(1196576845, 3) AS acquired',
      )
      if (rows<RowDataPacket & { acquired: boolean }>(lockResult)[0]?.acquired !== true) {
        throw new Error('Could not acquire the catalogue import advisory lock; another import may be running.')
      }
      lockHeld = true
    } catch (error) {
      lockConnection.release()
      lockConnection = null
      throw error
    }
  }

  try {
    const sourceRoot = await realpath(sourceDir)
    for (const product of products) {
      const productId = catalogueProductId(product.sourceKey)
      const baseHandle = catalogueProductHandle(product.sourceKey)
      const fallbackHandle = catalogueFallbackHandle(baseHandle)
      const manifestHash = productManifestHash(product)
      let sources: ImageSource[]
      try {
        const definitions = imagesByProduct.get(product.sourceKey) ?? []
        sources = []
        for (const image of definitions) {
          const source = await readSourceImage(sourceRoot, image)
          sources.push(source)
          report.sourceImageBytes += source.sourceBytes.byteLength
        }
      } catch (error) {
        report.conflictProducts++
        issue(report, product.sourceKey, error instanceof SourceChangedError ? 'source_changed' : 'source_unavailable',
          error instanceof SourceChangedError ? 'A source image changed after review; no rows or files were written.' : 'A reviewed source image is missing or unsafe; no rows or files were written.')
        continue
      }
      const imagesHash = imageManifestHash(sources)
      const ledger = ledgerTableExists ? await readLedgerTable(pool, product.sourceKey) : null
      if (ledger) {
        if (ledgerMatches(ledger, manifestHash, imagesHash, productId)) {
          try {
            const prepared = await prepareImages(sources, optimizeImage, mediaStorage)
            report.optimizedImageBytes += prepared.flatMap((image) => image.derivatives).reduce((total, derivative) => total + derivative.byteSize, 0)
            const files = await verifyLedgerUploadFiles(uploadsDir, prepared, apply, writeUpload, mediaStorage)
            report.repairedFiles += files.repairedFiles
            report.missingStorageKeys.push(...files.missingKeys)
            if (files.conflictKey) {
              report.conflictProducts++
              issue(report, product.sourceKey, 'stored_file_conflict', 'An imported image file differs from the expected immutable output; it was not overwritten.')
            } else if (files.failedKey) {
              report.failedProducts++
              report.missingStorageKeys.push(files.failedKey)
              issue(report, product.sourceKey, 'file_repair_failed', 'A missing imported image file could not be safely restored; no product rows were changed.')
            } else {
              report.skippedProducts++
            }
          } catch (error) {
            report.failedProducts++
            issue(report, product.sourceKey, safeCode(error), 'Stored image verification failed; no product rows were changed.')
          }
        } else {
          report.conflictProducts++
          issue(report, product.sourceKey, 'source_conflict', 'The source manifest or image pipeline changed since import; merchant edits were preserved.')
        }
        continue
      }

      const occupiedHandles = await findOccupiedProductHandles(pool, [baseHandle, fallbackHandle])
      const plannedHandle = availableProductHandle(baseHandle, occupiedHandles)
      if (!plannedHandle) {
        report.conflictProducts++
        issue(report, product.sourceKey, 'handle_conflict', 'Both deterministic catalogue handles are in use; neither existing product was changed.')
        continue
      }

      report.plannedProducts++
      report.plannedVariants += product.variants.length
      let prepared: PreparedImage[] = []
      try {
        prepared = await prepareImages(sources, optimizeImage, mediaStorage)
        report.optimizedImageBytes += prepared.flatMap((image) => image.derivatives).reduce((total, derivative) => total + derivative.byteSize, 0)
        if (!apply) {
          report.plannedHandles.push({ sourceKey: product.sourceKey, handle: plannedHandle })
          continue
        }

        const keys = outputKeys(prepared)
        const attemptedKeys: string[] = []
        let finalHandle = plannedHandle
        let connection: PoolConnection | null = null
        let transactionStarted = false
        let commitAttempted = false
        try {
          for (const image of prepared) {
            for (const derivative of image.derivatives) {
              attemptedKeys.push(derivative.storageKey)
              if (mediaStorage) await mediaStorage.uploadImmutable(derivative.storageKey, derivative.buffer, 'image/webp')
              else await writeUpload(uploadsDir, derivative.storageKey, derivative.buffer)
            }
          }
          connection = await pool.getConnection()
          await connection.beginTransaction()
          transactionStarted = true
          const [ledgerResult] = await connection.execute<LedgerRow[]>(
            `SELECT id, product_id, manifest_sha256, source_images_sha256, pipeline_version
             FROM catalogue_imports WHERE namespace = ? AND source_key = ? LIMIT 1 FOR UPDATE`,
            [IMPORT_NAMESPACE, product.sourceKey],
          )
          const currentLedger = rows<LedgerRow>(ledgerResult)[0] ?? null
          if (currentLedger) {
            if (ledgerMatches(currentLedger, manifestHash, imagesHash, productId)) {
              await connection.rollback()
              transactionStarted = false
              report.skippedProducts++
              continue
            }
            throw new TypeError('The catalogue ledger changed during import.')
          }
          const [handleResult] = await connection.execute<Array<RowDataPacket & { handle: string }>>(
            'SELECT handle FROM products WHERE handle IN (?, ?) FOR UPDATE', [baseHandle, fallbackHandle],
          )
          const transactionHandle = availableProductHandle(
            baseHandle,
            new Set(rows<RowDataPacket & { handle: string }>(handleResult).map((row) => row.handle)),
          )
          if (!transactionHandle) throw new TypeError('Both deterministic catalogue handles became unavailable.')
          finalHandle = transactionHandle

          await insertProductRows(connection, product, transactionHandle, productId, manifestHash, imagesHash, prepared)
          commitAttempted = true
          await connection.commit()
          transactionStarted = false
          report.importedProducts++
          report.importedVariants += product.variants.length
          report.importedImages += prepared.length
          report.importedHandles.push({ sourceKey: product.sourceKey, handle: finalHandle })
        } catch (error) {
          if (connection && transactionStarted && !commitAttempted) await connection.rollback().catch(() => undefined)
          connection?.release()
          connection = null
          if (commitAttempted) {
            try {
              const reconciled = await readLedgerTable(pool, product.sourceKey)
              if (reconciled && ledgerMatches(reconciled, manifestHash, imagesHash, productId)) {
                report.recoveredProducts++
                report.importedVariants += product.variants.length
                report.importedImages += prepared.length
                report.importedHandles.push({ sourceKey: product.sourceKey, handle: finalHandle })
                continue
              }
              report.failedProducts++
              report.unresolvedStorageKeys.push(...keys)
              issue(report, product.sourceKey, 'commit_uncertain', 'Commit status is uncertain. Keep the image files and rerun to reconcile the import ledger.')
            } catch {
              report.failedProducts++
              report.unresolvedStorageKeys.push(...keys)
              issue(report, product.sourceKey, 'commit_uncertain', 'Commit status could not be verified. Keep the image files and rerun to reconcile the import ledger.')
            }
          } else {
            report.failedProducts++
            issue(report, product.sourceKey, safeCode(error), 'The product transaction failed and was rolled back; rerun after resolving the database error.')
            try {
              report.orphanStorageKeys.push(...await collectOrphans(pool, uploadsDir, attemptedKeys, mediaStorage))
            } catch {
              report.unresolvedStorageKeys.push(...attemptedKeys)
            }
          }
        } finally {
          if (connection) connection.release()
        }
      } catch (error) {
        report.failedProducts++
        issue(report, product.sourceKey, safeCode(error), 'Image optimization or storage failed; no product rows were committed.')
        try {
          report.orphanStorageKeys.push(...await collectOrphans(pool, uploadsDir, outputKeys(prepared), mediaStorage))
        } catch {
          report.unresolvedStorageKeys.push(...outputKeys(prepared))
        }
      }
    }
  } finally {
    if (lockConnection) {
      try {
        if (lockHeld) await lockConnection.execute('SELECT pg_advisory_unlock(1196576845, 3)')
      } finally {
        lockConnection.release()
      }
    }
  }
  report.orphanStorageKeys = [...new Set(report.orphanStorageKeys)].sort()
  report.missingStorageKeys = [...new Set(report.missingStorageKeys)].sort()
  report.unresolvedStorageKeys = [...new Set(report.unresolvedStorageKeys)].sort()
  return report
}

async function readLedgerTable(pool: Pool, sourceKey: string): Promise<LedgerRow | null> {
  const [result] = await pool.execute<LedgerRow[]>(
    `SELECT id, product_id, manifest_sha256, source_images_sha256, pipeline_version
     FROM catalogue_imports WHERE namespace = ? AND source_key = ? LIMIT 1`,
    [IMPORT_NAMESPACE, sourceKey],
  )
  return rows<LedgerRow>(result)[0] ?? null
}
