import { randomUUID } from 'node:crypto'
import { lstat, rm } from 'node:fs/promises'
import express, { type Request, type Response } from 'express'
import path from 'node:path'
import type { Pool, RowDataPacket } from '../db/pool.js'
import type { RuntimeConfig } from '../config.js'
import { verifyCsrfToken } from '../domain/security.js'
import { getSessionByToken } from '../auth/service.js'
import { isAllowedOrigin } from '../auth/origin.js'
import { listCatalog, readHomepage } from '../storefront/service.js'
import { validateHomepageContent } from '../../src/services/homepageContentValidation.js'
import { createProduct, getAdminProduct, listAdminProducts, ProductAdminError, updateProduct } from './productService.js'
import { optimizeUploadedImage } from '../media/imageProcessing.js'
import { createSupabaseObjectStorage } from '../media/objectStorage.js'
import { writeImmutableUpload } from '../catalogue/imageStorage.js'
import { runCatalogueImport, type ImportReport } from '../catalogue/importer.js'
import { logSafeServerError } from '../errorLogging.js'
import { catalogueManifest } from '../catalogue/manifest.js'
import { reviewedImageManifest } from '../catalogue/imageManifest.js'
import {
  catalogueImportSourceDirectory,
  createCatalogueImportState,
  readCatalogueImportState,
  targetFingerprint,
  updateCatalogueImportState,
  verifyCatalogueSourceUpload,
} from '../catalogue/adminImport.js'
import { extractContentMediaReferences, hasMediaReferences } from './mediaReferences.js'
import {
  FulfillmentConflictError,
  listAdminOrders,
  readAdminSettings,
  RefundRestockError,
  restockRefundItems,
  updateAdminSetting,
  updateOrderFulfillment,
} from './operationsService.js'
import { InvalidOrderListQueryError, parseAdminOrderListQuery } from './orderQuery.js'

interface AdminContext {
  id: string
  email: string
}

function cookieName(config: RuntimeConfig): string {
  return config.publicOrigin.startsWith('https:') ? '__Host-mausam.sid' : 'mausam.sid'
}

function readCookie(request: Request, name: string): string | null {
  for (const part of (request.get('cookie') ?? '').split(';')) {
    const separator = part.indexOf('=')
    if (separator >= 0 && part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim() || null
  }
  return null
}

async function currentAdmin(request: Request, config: RuntimeConfig, pool: Pool): Promise<AdminContext | null> {
  const token = readCookie(request, cookieName(config))
  if (!token) return null
  const session = await getSessionByToken(pool, token)
  if (session?.user?.role !== 'admin') return null
  return { id: session.user.id, email: session.user.email }
}

async function requireAdminMutation(
  request: Request,
  response: Response,
  config: RuntimeConfig,
  pool: Pool | null,
): Promise<AdminContext | null> {
  if (!isAllowedOrigin(request.get('origin'), config.publicOrigin)) {
    response.status(403).json({ error: 'The request origin is not allowed.' })
    return null
  }
  if (!pool || !config.sessionSecret) {
    response.status(503).json({ error: 'Admin services are not configured.' })
    return null
  }
  const token = readCookie(request, cookieName(config))
  const session = token ? await getSessionByToken(pool, token) : null
  if (!token || !session || session.user?.role !== 'admin') {
    response.status(401).json({ error: 'Sign in with an administrator account.' })
    return null
  }
  if (!verifyCsrfToken(request.get('x-csrf-token') ?? '', token, config.sessionSecret)) {
    response.status(403).json({ error: 'Your security token expired. Refresh and try again.' })
    return null
  }
  return { id: session.user.id, email: session.user.email }
}

function pageOffset(cursor: unknown): number {
  if (typeof cursor !== 'string' || cursor.length > 64) return 0
  try {
    const offset = Number(Buffer.from(cursor, 'base64url').toString('utf8'))
    return Number.isSafeInteger(offset) && offset >= 0 && offset <= 100_000 ? offset : 0
  } catch {
    return 0
  }
}

function sendProductError(response: Response, error: unknown, event: string) {
  if (error instanceof ProductAdminError) {
    response.status(error.status).json({ error: error.message, code: error.code })
    return
  }
  if (error instanceof TypeError) {
    response.status(400).json({ error: error.message })
    return
  }
  logSafeServerError(event, error)
  response.status(503).json({ error: 'The product could not be saved.' })
}

function catalogueProductFromKey(value: unknown) {
  if (typeof value !== 'string' || value.length > 191) return null
  return catalogueManifest.find((product) => product.sourceKey === value) ?? null
}

function catalogueDryRunIsClean(report: ImportReport): boolean {
  return report.dryRun && report.databaseVerified && report.conflictProducts === 0 && report.failedProducts === 0 &&
    report.issues.length === 0 && (report.plannedProducts === 1 || report.skippedProducts === 1)
}

function catalogueApplyIsComplete(report: ImportReport): boolean {
  return !report.dryRun && report.databaseVerified && report.conflictProducts === 0 && report.failedProducts === 0 &&
    report.issues.length === 0 && report.importedProducts + report.recoveredProducts + report.skippedProducts === 1
}

async function verifyCatalogueDatabase(pool: Pool, config: RuntimeConfig): Promise<{ databaseName: string; fingerprint: string }> {
  if (!config.database) throw new TypeError('Database services are not configured.')
  const [rows] = await pool.execute<Array<RowDataPacket & { database_name: string | null }>>('SELECT current_database() AS database_name')
  const databaseName = rows[0]?.database_name
  if (databaseName !== config.database.name) throw new Error('The active database does not match the configured target.')
  return { databaseName, fingerprint: targetFingerprint(config.database) }
}

export function createAdminRouter(config: RuntimeConfig, pool: Pool | null): express.Router {
  const router = express.Router()
  const mediaStorage = config.supabaseStorage ? createSupabaseObjectStorage(config.supabaseStorage) : null

  const authorizeCatalogueMutation: express.RequestHandler = async (request, response, next) => {
    try {
      const admin = await requireAdminMutation(request, response, config, pool)
      if (!admin) return
      if (config.mode === 'live') {
        response.status(409).json({ error: 'The initial catalogue import is disabled in live mode.' })
        return
      }
      response.locals.admin = admin
      next()
    } catch {
      response.status(503).json({ error: 'The catalogue import could not be authorized.' })
    }
  }

  router.get('/session', async (request, response) => {
    if (!pool) {
      response.json({ configured: false, authenticated: false })
      return
    }
    try {
      const admin = await currentAdmin(request, config, pool)
      response.json({ configured: true, authenticated: Boolean(admin), ...(admin ? { email: admin.email } : {}) })
    } catch {
      response.status(503).json({ error: 'Admin services are temporarily unavailable.' })
    }
  })

  router.get('/catalogue-import', async (request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'Admin services are not configured.' })
      return
    }
    try {
      const admin = await currentAdmin(request, config, pool)
      if (!admin) {
        response.status(401).json({ error: 'Sign in with an administrator account.' })
        return
      }
      if (config.mode === 'live') {
        response.json({
          disabled: true,
          mode: 'live',
          reason: 'The initial catalogue importer is for setup and is disabled on the live store. Manage products below.',
        })
        return
      }
      if (!config.database || !config.uploadsDir) {
        response.status(503).json({ error: 'Catalogue import requires the database and persistent uploads directory.' })
        return
      }
      const target = await verifyCatalogueDatabase(pool, config)
      const state = await readCatalogueImportState(config.uploadsDir, admin.id, target.databaseName, target.fingerprint)
      const sourceDirectory = catalogueImportSourceDirectory(config.uploadsDir)
      const products = catalogueManifest.map((product) => ({
        sourceKey: product.sourceKey,
        title: product.title,
        variantCount: product.variants.length,
        imagePaths: reviewedImageManifest.filter((image) => image.disposition === 'include' && image.productSourceKey === product.sourceKey)
          .map((image) => image.relativePath),
      }))
      const includedImages = reviewedImageManifest.filter((image) => image.disposition === 'include')
      const stagedPaths: string[] = []
      for (const image of includedImages) {
        try {
          const metadata = await lstat(path.join(sourceDirectory, ...image.relativePath.split('/')))
          if (metadata.isFile() && !metadata.isSymbolicLink()) stagedPaths.push(image.relativePath)
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        }
      }
      response.json({
        disabled: false,
        started: Boolean(state),
        mode: config.mode,
        databaseName: target.databaseName,
        targetFingerprint: target.fingerprint,
        totalProducts: catalogueManifest.length,
        totalVariants: catalogueManifest.reduce((count, product) => count + product.variants.length, 0),
        totalImages: includedImages.length,
        stagedImagePaths: stagedPaths,
        dryRunSourceKeys: state?.dryRunSourceKeys ?? [],
        appliedSourceKeys: state?.appliedSourceKeys ?? [],
        sourceCleaned: state?.sourceCleaned ?? false,
        products,
        images: includedImages.map((image) => ({ relativePath: image.relativePath })),
      })
    } catch (error) {
      if (error instanceof TypeError) {
        response.status(409).json({ error: error.message })
        return
      }
      response.status(503).json({ error: 'Catalogue import status could not be loaded.' })
    }
  })

  router.post('/catalogue-import/start', authorizeCatalogueMutation, async (request, response) => {
    if (!pool || !config.database || !config.uploadsDir) {
      response.status(503).json({ error: 'Catalogue import requires the database and persistent uploads directory.' })
      return
    }
    const admin = response.locals.admin as AdminContext
    try {
      const target = await verifyCatalogueDatabase(pool, config)
      let state = await readCatalogueImportState(config.uploadsDir, admin.id, target.databaseName, target.fingerprint)
      if (!state) {
        state = await updateCatalogueImportState(config.uploadsDir, (current) => {
          if (current && (current.adminId !== admin.id || current.databaseName !== target.databaseName ||
            current.targetFingerprint !== target.fingerprint)) {
            throw new TypeError('A staged import already exists for a different administrator or database target.')
          }
          return current ?? createCatalogueImportState(admin.id, target.databaseName, target.fingerprint)
        })
      }
      response.json({ started: true, databaseName: state.databaseName, targetFingerprint: state.targetFingerprint })
    } catch (error) {
      if (error instanceof TypeError) {
        response.status(409).json({ error: error.message })
        return
      }
      response.status(503).json({ error: 'The catalogue import could not be started.' })
    }
  })

  router.put('/catalogue-import/source', authorizeCatalogueMutation,
    express.raw({ type: 'application/octet-stream', limit: '12mb' }), async (request, response) => {
      if (!pool || !config.database || !config.uploadsDir) {
        response.status(503).json({ error: 'Catalogue import storage is not configured.' })
        return
      }
      const admin = response.locals.admin as AdminContext
      const relativePath = typeof request.query.path === 'string' ? request.query.path : ''
      if (!Buffer.isBuffer(request.body)) {
        response.status(400).json({ error: 'Choose a valid source image.' })
        return
      }
      try {
        const target = await verifyCatalogueDatabase(pool, config)
        const state = await readCatalogueImportState(config.uploadsDir, admin.id, target.databaseName, target.fingerprint)
        if (!state || state.sourceCleaned) {
          response.status(409).json({ error: 'Start or resume the catalogue import before uploading source photos.' })
          return
        }
        const image = verifyCatalogueSourceUpload(relativePath, request.body)
        await writeImmutableUpload(catalogueImportSourceDirectory(config.uploadsDir), image.relativePath, request.body)
        response.json({ uploaded: true, relativePath: image.relativePath })
      } catch (error) {
        if (error instanceof TypeError) {
          response.status(400).json({ error: error.message })
          return
        }
        response.status(503).json({ error: 'The reviewed source photo could not be staged.' })
      }
    })

  router.post('/catalogue-import/dry-run', authorizeCatalogueMutation, async (request, response) => {
    if (!pool || !config.database || !config.uploadsDir) {
      response.status(503).json({ error: 'Catalogue import services are not configured.' })
      return
    }
    const admin = response.locals.admin as AdminContext
    const product = catalogueProductFromKey(request.body?.sourceKey)
    if (!product) {
      response.status(400).json({ error: 'Choose a product from the reviewed catalogue.' })
      return
    }
    try {
      const target = await verifyCatalogueDatabase(pool, config)
      const state = await readCatalogueImportState(config.uploadsDir, admin.id, target.databaseName, target.fingerprint)
      if (!state || state.sourceCleaned) {
        response.status(409).json({ error: 'Start the catalogue import and stage its reviewed photos first.' })
        return
      }
      const report = await runCatalogueImport({
        pool,
        uploadsDir: config.uploadsDir,
        sourceDir: catalogueImportSourceDirectory(config.uploadsDir),
        apply: false,
        products: [product],
      })
      const clean = catalogueDryRunIsClean(report)
      await updateCatalogueImportState(config.uploadsDir, (current) => {
        if (!current || current.adminId !== admin.id || current.targetFingerprint !== target.fingerprint) {
          throw new TypeError('The catalogue import state changed. Reload and try again.')
        }
        return {
          ...current,
          dryRunSourceKeys: clean
            ? [...new Set([...current.dryRunSourceKeys, product.sourceKey])]
            : current.dryRunSourceKeys.filter((key) => key !== product.sourceKey),
        }
      })
      response.json({ readyToApply: clean, report })
    } catch (error) {
      if (error instanceof TypeError) {
        logSafeServerError('admin.catalogue.dry_run', error)
        response.status(409).json({ error: error.message })
        return
      }
      logSafeServerError('admin.catalogue.dry_run', error)
      response.status(503).json({ error: 'The product dry run could not be completed.' })
    }
  })

  router.post('/catalogue-import/apply', authorizeCatalogueMutation, async (request, response) => {
    if (!pool || !config.database || !config.uploadsDir) {
      response.status(503).json({ error: 'Catalogue import services are not configured.' })
      return
    }
    const admin = response.locals.admin as AdminContext
    const product = catalogueProductFromKey(request.body?.sourceKey)
    if (!product) {
      response.status(400).json({ error: 'Choose a product from the reviewed catalogue.' })
      return
    }
    if (request.body?.databaseName !== config.database.name || request.body?.targetFingerprint !== targetFingerprint(config.database)) {
      response.status(409).json({ error: 'The database confirmation no longer matches this app. Reload and dry-run again.' })
      return
    }
    try {
      const target = await verifyCatalogueDatabase(pool, config)
      const state = await readCatalogueImportState(config.uploadsDir, admin.id, target.databaseName, target.fingerprint)
      if (!state || state.sourceCleaned || !state.dryRunSourceKeys.includes(product.sourceKey)) {
        response.status(409).json({ error: 'Run a successful dry run for this product before applying it.' })
        return
      }
      const report = await runCatalogueImport({
        pool,
        uploadsDir: config.uploadsDir,
        sourceDir: catalogueImportSourceDirectory(config.uploadsDir),
        apply: true,
        expectedDatabase: target.databaseName,
        products: [product],
        ...(mediaStorage ? { mediaStorage } : {}),
      })
      const completed = catalogueApplyIsComplete(report)
      if (completed) {
        await updateCatalogueImportState(config.uploadsDir, (current) => {
          if (!current || current.adminId !== admin.id || current.targetFingerprint !== target.fingerprint) {
            throw new TypeError('The catalogue import state changed. Reload before continuing.')
          }
          return { ...current, appliedSourceKeys: [...new Set([...current.appliedSourceKeys, product.sourceKey])] }
        })
      }
      response.json({ completed, report })
    } catch (error) {
      if (error instanceof TypeError) {
        response.status(409).json({ error: error.message })
        return
      }
      response.status(503).json({ error: 'The product could not be applied. It is safe to retry after checking its status.' })
    }
  })

  router.post('/catalogue-import/cleanup', authorizeCatalogueMutation, async (_request, response) => {
    if (!pool || !config.database || !config.uploadsDir) {
      response.status(503).json({ error: 'Catalogue import storage is not configured.' })
      return
    }
    const admin = response.locals.admin as AdminContext
    try {
      const target = await verifyCatalogueDatabase(pool, config)
      const state = await readCatalogueImportState(config.uploadsDir, admin.id, target.databaseName, target.fingerprint)
      if (!state || catalogueManifest.some((product) => !state.appliedSourceKeys.includes(product.sourceKey))) {
        response.status(409).json({ error: 'Source photos can be cleared only after every catalogue product is applied.' })
        return
      }
      await rm(catalogueImportSourceDirectory(config.uploadsDir), { recursive: true, force: true })
      await updateCatalogueImportState(config.uploadsDir, (current) => {
        if (!current || current.adminId !== admin.id || current.targetFingerprint !== target.fingerprint) {
          throw new TypeError('The catalogue import state changed during cleanup.')
        }
        return { ...current, sourceCleaned: true }
      })
      response.json({ cleaned: true })
    } catch (error) {
      if (error instanceof TypeError) {
        response.status(409).json({ error: error.message })
        return
      }
      response.status(503).json({ error: 'Staged source photos could not be cleared.' })
    }
  })

  router.get('/content', async (request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'Admin services are not configured.' })
      return
    }
    try {
      if (!await currentAdmin(request, config, pool)) {
        response.status(401).json({ error: 'Sign in with an administrator account.' })
        return
      }
      const content = await readHomepage(pool)
      response.json({ content, exists: content !== null })
    } catch {
      response.status(503).json({ error: 'Homepage content could not be loaded.' })
    }
  })

  router.post('/content', async (request, response) => {
    const admin = await requireAdminMutation(request, response, config, pool)
    if (!admin || !pool) return
    let content
    try {
      content = validateHomepageContent(request.body)
      if (!content) throw new TypeError('Homepage content is required.')
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : 'The homepage content is invalid.' })
      return
    }
    try {
      const connection = await pool.getConnection()
      let transactionStarted = false
      try {
        await connection.beginTransaction()
        transactionStarted = true
        const mediaReferences = extractContentMediaReferences(content)
        if (mediaReferences.length) {
          const mediaIds = [...new Set(mediaReferences.map((image) => image.id))]
          const placeholders = mediaIds.map(() => '?').join(', ')
          const [mediaRows] = await connection.execute<Array<RowDataPacket & { id: string; public_url: string }>>(
            `SELECT id, public_url FROM media WHERE id IN (${placeholders}) ORDER BY id FOR UPDATE`,
            mediaIds,
          )
          const mediaById = new Map(mediaRows.map((media) => [media.id, media.public_url]))
          if (mediaById.size !== mediaIds.length || mediaReferences.some((image) => mediaById.get(image.id) !== image.url)) {
            throw new TypeError('Homepage image references must match files in the site media library.')
          }
        }
        const featured = content.featuredProductIds
        if (featured.length) {
          const placeholders = featured.map(() => '?').join(', ')
          const [rows] = await connection.execute<Array<RowDataPacket & { id: string }>>(
            `SELECT id FROM products WHERE id IN (${placeholders}) FOR UPDATE`,
            featured,
          )
          if (rows.length !== featured.length) throw new TypeError('Every featured product must exist in the catalogue.')
        }
        await connection.execute('UPDATE products SET featured = 0 WHERE featured = 1')
        if (featured.length) {
          const placeholders = featured.map(() => '?').join(', ')
          await connection.execute(`UPDATE products SET featured = 1 WHERE id IN (${placeholders})`, featured)
        }
        await connection.execute(
          `INSERT INTO content_records (content_key, payload_json, revision, updated_by)
           VALUES ('homepage', ?, 1, ?)
           ON CONFLICT (content_key) DO UPDATE SET payload_json = EXCLUDED.payload_json,
             revision = content_records.revision + 1, updated_by = EXCLUDED.updated_by`,
          [JSON.stringify(content), admin.id],
        )
        await connection.execute(
          `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
           VALUES (?, ?, 'homepage_updated', 'content', 'homepage', NULL)`,
          [randomUUID(), admin.id],
        )
        await connection.commit()
        transactionStarted = false
      } catch (error) {
        if (transactionStarted) await connection.rollback()
        throw error
      } finally {
        connection.release()
      }
      response.json({ content })
    } catch (error) {
      if (error instanceof TypeError) {
        response.status(400).json({ error: error.message })
        return
      }
      response.status(503).json({ error: 'Homepage content could not be saved.' })
    }
  })

  router.get('/products', async (request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'Admin services are not configured.' })
      return
    }
    try {
      if (!await currentAdmin(request, config, pool)) {
        response.status(401).json({ error: 'Sign in with an administrator account.' })
        return
      }
      const result = await listCatalog(pool, { admin: true, after: typeof request.query.after === 'string' ? request.query.after : null })
      response.json({
        ...result,
        products: result.products.map((product) => ({
          id: product.id,
          handle: product.handle,
          title: product.title,
          image: product.image ? { url: product.image.url, altText: product.image.altText } : null,
          status: product.status,
        })),
      })
    } catch {
      response.status(503).json({ error: 'Products could not be loaded.' })
    }
  })

  router.get('/products/manage', async (request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'Admin services are not configured.' })
      return
    }
    try {
      if (!await currentAdmin(request, config, pool)) {
        response.status(401).json({ error: 'Sign in with an administrator account.' })
        return
      }
      response.json(await listAdminProducts(pool, typeof request.query.after === 'string' ? request.query.after : null))
    } catch {
      response.status(503).json({ error: 'Products could not be loaded.' })
    }
  })

  router.get('/products/manage/:productId', async (request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'Admin services are not configured.' })
      return
    }
    try {
      if (!await currentAdmin(request, config, pool)) {
        response.status(401).json({ error: 'Sign in with an administrator account.' })
        return
      }
      const product = await getAdminProduct(pool, request.params.productId ?? '')
      if (!product) {
        response.status(404).json({ error: 'The product was not found.' })
        return
      }
      response.json({ product })
    } catch {
      response.status(503).json({ error: 'The product could not be loaded.' })
    }
  })

  router.post('/products', async (request, response) => {
    const admin = await requireAdminMutation(request, response, config, pool)
    if (!admin || !pool) return
    try {
      const id = await createProduct(pool, admin.id, request.body)
      response.status(201).json({ product: await getAdminProduct(pool, id) })
    } catch (error) {
      sendProductError(response, error, 'admin.product.create')
    }
  })

  router.put('/products/manage/:productId', async (request, response) => {
    const admin = await requireAdminMutation(request, response, config, pool)
    if (!admin || !pool) return
    try {
      await updateProduct(pool, admin.id, request.params.productId ?? '', request.body)
      const product = await getAdminProduct(pool, request.params.productId ?? '')
      response.json({ product })
    } catch (error) {
      sendProductError(response, error, 'admin.product.update')
    }
  })

  router.get('/settings', async (request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'Admin services are not configured.' })
      return
    }
    try {
      if (!await currentAdmin(request, config, pool)) {
        response.status(401).json({ error: 'Sign in with an administrator account.' })
        return
      }
      response.json({ settings: await readAdminSettings(pool) })
    } catch {
      response.status(503).json({ error: 'Store settings could not be loaded.' })
    }
  })

  router.put('/settings/:key', async (request, response) => {
    const admin = await requireAdminMutation(request, response, config, pool)
    if (!admin || !pool) return
    try {
      const value = await updateAdminSetting(pool, admin.id, request.params.key ?? '', request.body)
      response.json({ key: request.params.key, value })
    } catch (error) {
      if (error instanceof TypeError) {
        response.status(400).json({ error: error.message })
        return
      }
      response.status(503).json({ error: 'Store settings could not be saved.' })
    }
  })

  router.get('/orders', async (request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'Admin services are not configured.' })
      return
    }
    try {
      if (!await currentAdmin(request, config, pool)) {
        response.status(401).json({ error: 'Sign in with an administrator account.' })
        return
      }
      response.json(await listAdminOrders(pool, parseAdminOrderListQuery(request.query)))
    } catch (error) {
      if (error instanceof InvalidOrderListQueryError) {
        response.status(400).json({ error: error.message })
        return
      }
      response.status(503).json({ error: 'Orders could not be loaded.' })
    }
  })

  router.put('/orders/:orderId/fulfillment', async (request, response) => {
    const admin = await requireAdminMutation(request, response, config, pool)
    if (!admin || !pool) return
    try {
      await updateOrderFulfillment(pool, admin.id, request.params.orderId ?? '', request.body)
      response.status(204).end()
    } catch (error) {
      if (error instanceof TypeError) {
        response.status(400).json({ error: error.message })
        return
      }
      if (error instanceof FulfillmentConflictError) {
        response.status(409).json({ error: error.message })
        return
      }
      if (error instanceof Error && error.name === 'OrderNotFoundError') {
        response.status(404).json({ error: error.message })
        return
      }
      response.status(503).json({ error: 'Order fulfilment could not be updated.' })
    }
  })

  router.post('/refunds/:refundId/restock', async (request, response) => {
    const admin = await requireAdminMutation(request, response, config, pool)
    if (!admin || !pool) return
    const refundId = request.params.refundId ?? ''
    if (!/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(refundId)) {
      response.status(400).json({ error: 'The refund ID is invalid.' })
      return
    }
    try {
      await restockRefundItems(pool, admin.id, refundId, request.body)
      response.status(204).end()
    } catch (error) {
      if (error instanceof TypeError) {
        response.status(400).json({ error: error.message })
        return
      }
      if (error instanceof RefundRestockError) {
        response.status(error.status).json({ error: error.message })
        return
      }
      response.status(503).json({ error: 'Refund stock could not be updated.' })
    }
  })

  router.get('/files', async (request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'Admin services are not configured.' })
      return
    }
    try {
      if (!await currentAdmin(request, config, pool)) {
        response.status(401).json({ error: 'Sign in with an administrator account.' })
        return
      }
      const offset = pageOffset(request.query.after)
      const [rows] = await pool.execute<Array<RowDataPacket & {
        id: string
        public_url: string
        alt_text: string
        is_bundled: number
      }>>(
        `SELECT id, public_url, alt_text, is_bundled FROM media ORDER BY created_at DESC, id LIMIT 101 OFFSET ?`,
        [offset],
      )
      const hasNextPage = rows.length > 100
      response.json({
        files: rows.slice(0, 100).map((file) => ({
          id: file.id,
          url: file.public_url,
          altText: file.alt_text || null,
          fileStatus: 'READY',
          isBundled: Boolean(file.is_bundled),
        })),
        pageInfo: {
          hasNextPage,
          endCursor: hasNextPage ? Buffer.from(String(offset + 100)).toString('base64url') : null,
        },
      })
    } catch {
      response.status(503).json({ error: 'The media library could not be loaded.' })
    }
  })

  router.post('/files', async (request, response, next) => {
    try {
      const admin = await requireAdminMutation(request, response, config, pool)
      if (!admin) return
      response.locals.admin = admin
      next()
    } catch {
      response.status(503).json({ error: 'The media upload could not be authorized.' })
    }
  }, express.raw({ type: 'application/octet-stream', limit: '10mb' }), async (request, response) => {
    if (!pool || !mediaStorage) {
      response.status(503).json({ error: 'Persistent media storage is not configured.' })
      return
    }
    const admin = response.locals.admin as AdminContext | undefined
    if (!admin || !Buffer.isBuffer(request.body)) {
      response.status(400).json({ error: 'Choose a valid image file.' })
      return
    }
    const altText = typeof request.query.altText === 'string' ? request.query.altText.trim() : ''
    if (altText.length > 300 || Array.from(altText).some((character) => {
      const code = character.codePointAt(0) ?? 0
      return code < 32 || code === 127
    })) {
      response.status(400).json({ error: 'Image description is invalid.' })
      return
    }
    let uploadedStorageKey: string | null = null
    let databaseCommitAttempted = false
    try {
      const optimized = await optimizeUploadedImage(request.body)
      const id = randomUUID()
      const filename = `${id}.webp`
      uploadedStorageKey = `uploads/${filename}`
      await mediaStorage.uploadImmutable(uploadedStorageKey, optimized.buffer, 'image/webp')
      const publicUrl = mediaStorage.publicUrl(uploadedStorageKey)
      const connection = await pool.getConnection()
      let transactionStarted = false
      try {
        await connection.beginTransaction()
        transactionStarted = true
        await connection.execute(
          `INSERT INTO media (id, storage_key, public_url, mime_type, alt_text, width, height, byte_size, uploaded_by)
           VALUES (?, ?, ?, 'image/webp', ?, ?, ?, ?, ?)`,
          [id, uploadedStorageKey, publicUrl, altText, optimized.width, optimized.height, optimized.buffer.length, admin.id],
        )
        await connection.execute(
          `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
           VALUES (?, ?, 'media_uploaded', 'media', ?, ?)`,
          [randomUUID(), admin.id, id, JSON.stringify({ mimeType: 'image/webp', bytes: optimized.buffer.length })],
        )
        databaseCommitAttempted = true
        await connection.commit()
        transactionStarted = false
      } catch (error) {
        if (transactionStarted) await connection.rollback()
        throw error
      } finally {
        connection.release()
      }
      response.status(201).json({ file: { id, url: publicUrl, altText: altText || null, fileStatus: 'READY', isBundled: false } })
    } catch (error) {
      if (uploadedStorageKey && !databaseCommitAttempted) {
        await mediaStorage.remove([uploadedStorageKey]).catch((cleanupError) => {
          logSafeServerError('admin.media.upload_cleanup', cleanupError)
        })
      }
      if (error instanceof TypeError) {
        response.status(400).json({ error: error.message })
        return
      }
      response.status(503).json({ error: 'The image could not be saved to persistent media storage.' })
    }
  })

  router.delete('/files/:mediaId', async (request, response) => {
    const admin = await requireAdminMutation(request, response, config, pool)
    if (!admin || !pool) return
    if (!mediaStorage) {
      response.status(503).json({ error: 'Persistent media storage is not configured.' })
      return
    }
    const mediaId = request.params.mediaId ?? ''
    if (!/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(mediaId)) {
      response.status(400).json({ error: 'The media file ID is invalid.' })
      return
    }
    try {
      const connection = await pool.getConnection()
      let storageKeys: string[] = []
      try {
        await connection.beginTransaction()
        const [mediaRows] = await connection.execute<Array<RowDataPacket & {
          storage_key: string
          public_url: string
          is_bundled: number
        }>>(
          'SELECT storage_key, public_url, is_bundled FROM media WHERE id = ? FOR UPDATE', [mediaId],
        )
        const media = mediaRows[0]
        if (!media) {
          await connection.rollback()
          response.status(404).json({ error: 'The media file was not found.' })
          return
        }
        if (media.is_bundled) {
          await connection.rollback()
          response.status(409).json({ error: 'Bundled site artwork cannot be deleted.' })
          return
        }
        const [derivativeRows] = await connection.execute<Array<RowDataPacket & { storage_key: string; public_url: string }>>(
          'SELECT storage_key, public_url FROM media_derivatives WHERE media_id = ? ORDER BY derivative_kind FOR UPDATE',
          [mediaId],
        )
        const mediaUrls = [media.public_url, ...derivativeRows.map((row) => row.public_url)]
        const urlPlaceholders = mediaUrls.map(() => '?').join(', ')
        const [productRows] = await connection.execute<Array<RowDataPacket & { id: string }>>(
          `SELECT id FROM products WHERE media_id = ? OR image_url IN (${urlPlaceholders}) LIMIT 1 FOR UPDATE`,
          [mediaId, ...mediaUrls],
        )
        const [galleryRows] = await connection.execute<Array<RowDataPacket & { id: string }>>(
          'SELECT id FROM product_images WHERE media_id = ? LIMIT 1 FOR UPDATE', [mediaId],
        )
        const [orderRows] = await connection.execute<Array<RowDataPacket & { id: string }>>(
          `SELECT id FROM order_items WHERE image_url IN (${urlPlaceholders}) LIMIT 1 FOR UPDATE`, mediaUrls,
        )
        const [contentRows] = await connection.execute<Array<RowDataPacket & { payload_json: string }>>(
          'SELECT payload_json FROM content_records',
        )
        if (hasMediaReferences({
          mediaId,
          publicUrls: mediaUrls,
          productReferences: productRows.length > 0,
          galleryReferences: galleryRows.length > 0,
          orderItemReferences: orderRows.length > 0,
          contentRecords: contentRows,
        })) {
          await connection.rollback()
          response.status(409).json({ error: 'This image is still used by a product, page, or order. Replace those references before deleting it.' })
          return
        }
        storageKeys = [...new Set([media.storage_key, ...derivativeRows.map((row) => row.storage_key)])]
        await connection.execute('DELETE FROM media WHERE id = ?', [mediaId])
        for (const [index, storageKey] of storageKeys.entries()) {
          await connection.execute(
            `INSERT INTO background_jobs (id, job_key, job_type, payload_json, status, available_at)
             VALUES (?, ?, 'media.delete', ?, 'queued', CURRENT_TIMESTAMP(3)) ON CONFLICT (job_key) DO NOTHING`,
            [randomUUID(), `media-delete:${mediaId}:${index}`, JSON.stringify({ storageKey })],
          )
        }
        await connection.execute(
          `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
           VALUES (?, ?, 'media_deleted', 'media', ?, NULL)`,
          [randomUUID(), admin.id, mediaId],
        )
        await connection.commit()
      } catch (error) {
        await connection.rollback()
        throw error
      } finally {
        connection.release()
      }
      response.status(204).end()
    } catch {
      response.status(503).json({ error: 'The media file could not be deleted.' })
    }
  })

  router.use((error: unknown, _request: Request, response: Response, next: express.NextFunction) => {
    if (typeof error === 'object' && error !== null && 'type' in error && error.type === 'entity.too.large') {
      response.status(413).json({ error: 'A reviewed source photo must be 12 MB or smaller.' })
      return
    }
    next(error)
  })

  return router
}
