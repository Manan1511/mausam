import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { catalogueProductHandle, catalogueProductId, runCatalogueImport } from '../server/catalogue/importer.ts'
import { catalogueManifest } from '../server/catalogue/manifest.ts'
import { writeImmutableUpload } from '../server/catalogue/imageStorage.ts'
import { databaseTargetFingerprint, parseCommandOptions, validateApplyConfiguration } from '../server/commands/import-catalogue.ts'
import type { CatalogueProductDefinition } from '../server/catalogue/manifest.ts'
import type { ReviewedProductImage } from '../server/catalogue/imageManifest.ts'

const DB_NAME = 'mausam_dev_test'

function definition(sourceKey: string, title = sourceKey): CatalogueProductDefinition {
  return {
    sourceKey,
    title,
    category: 'candles',
    description: 'Test description',
    variants: [{ sourceKey: `${sourceKey}-standard`, title: 'Standard', options: {}, pricePaise: 12345, currency: 'INR', stockQuantity: 0 }],
  }
}

interface FakeState {
  databaseName: string
  lockResult: number
  products: Map<string, { id: string; handle: string; title: string }>
  ledger: Map<string, { id: string; sourceKey: string; productId: string; manifestHash: string; imagesHash: string; pipelineVersion: string }>
  writes: number
  failProductIds: Set<string>
  failOnceProductIds: Set<string>
  commitThrowsAfterApply: boolean
  eventOrder: string[]
  files: Map<string, Buffer>
}

class FakeConnection {
  private stagedProducts: Array<{ id: string; handle: string; title: string }> = []
  private stagedLedger: Array<{ id: string; sourceKey: string; productId: string; manifestHash: string; imagesHash: string; pipelineVersion: string }> = []
  private productId = ''

  constructor(private readonly state: FakeState) {}

  async execute(sql: string, values: unknown[] = []): Promise<[unknown, unknown]> {
    const normalized = sql.replace(/\s+/g, ' ').trim()
    if (normalized.startsWith('SELECT pg_try_advisory_lock')) return [[{ acquired: this.state.lockResult === 1 }], []]
    if (normalized.startsWith('SELECT pg_advisory_unlock')) return [[{ pg_advisory_unlock: true }], []]
    if (normalized.includes('FROM products') && normalized.includes('handle IN')) {
      const handles = new Set(values as string[])
      const matches = [...this.state.products.values()].filter((product) => handles.has(product.handle)).map((product) => ({ handle: product.handle }))
      return [matches, []]
    }
    if (normalized.includes('FROM catalogue_imports') || normalized.includes('FROM products') ||
      normalized.includes('FROM media') || normalized.includes('FROM media_derivatives')) return [[], []]
    if (normalized.startsWith('INSERT INTO products')) {
      const [id, handle, title] = values as string[]
      this.productId = id
      if (this.state.failProductIds.has(id) || this.state.failOnceProductIds.has(id)) {
        this.state.failOnceProductIds.delete(id)
        throw Object.assign(new Error('injected test failure'), { code: 'ER_TEST_FAILURE' })
      }
      this.stagedProducts.push({ id, handle, title })
      this.state.writes++
      return [{ affectedRows: 1 }, []]
    }
    if (normalized.startsWith('INSERT INTO catalogue_imports')) {
      const [id, _namespace, sourceKey, productId, manifestHash, imagesHash, pipelineVersion] = values as string[]
      this.stagedLedger.push({ id, sourceKey, productId, manifestHash, imagesHash, pipelineVersion })
      this.state.writes++
      return [{ affectedRows: 1 }, []]
    }
    if (normalized.startsWith('INSERT INTO media') || normalized.startsWith('INSERT INTO product_variants') ||
      normalized.startsWith('INSERT INTO product_images') || normalized.startsWith('INSERT INTO media_derivatives') ||
      normalized.startsWith('INSERT INTO audit_log')) {
      this.state.writes++
      return [{ affectedRows: 1 }, []]
    }
    if (normalized.includes('FROM media') || normalized.includes('FROM media_derivatives')) return [[], []]
    throw new Error(`Unexpected fake connection SQL: ${normalized}`)
  }

  async beginTransaction(): Promise<void> { this.state.eventOrder.push('begin') }
  async commit(): Promise<void> {
    this.state.products = new Map([...this.state.products, ...this.stagedProducts.map((product) => [product.id, product])])
    this.state.ledger = new Map([...this.state.ledger, ...this.stagedLedger.map((row) => [row.sourceKey, row])])
    this.state.eventOrder.push('commit')
    if (this.state.commitThrowsAfterApply) {
      this.state.commitThrowsAfterApply = false
      throw Object.assign(new Error('connection lost after commit'), { code: 'PROTOCOL_CONNECTION_LOST' })
    }
  }
  async rollback(): Promise<void> {
    this.stagedProducts = []
    this.stagedLedger = []
    this.state.eventOrder.push('rollback')
  }
  release(): void {}
  get stagedProductId(): string { return this.productId }
}

class FakePool {
  readonly state: FakeState = {
    databaseName: DB_NAME,
    lockResult: 1,
    products: new Map(),
    ledger: new Map(),
    writes: 0,
    failProductIds: new Set(),
    failOnceProductIds: new Set(),
    commitThrowsAfterApply: false,
    eventOrder: [],
    files: new Map(),
  }
  tableExists = true

  async execute(sql: string, values: unknown[] = []): Promise<[unknown, unknown]> {
    const normalized = sql.replace(/\s+/g, ' ').trim()
    if (normalized.startsWith('SELECT current_database()')) return [[{ database_name: this.state.databaseName }], []]
    if (normalized.includes('information_schema.tables')) return [[{ present: this.tableExists ? 1 : 0 }], []]
    if (normalized.includes('FROM catalogue_imports')) {
      const sourceKey = String(values[1] ?? '')
      const ledger = this.state.ledger.get(sourceKey)
      return [[...(ledger ? [{
        id: ledger.id, product_id: ledger.productId, manifest_sha256: ledger.manifestHash,
        source_images_sha256: ledger.imagesHash, pipeline_version: ledger.pipelineVersion,
      }] : [])], []]
    }
    if (normalized.includes('FROM products') && normalized.includes('handle IN')) {
      const handles = new Set(values as string[])
      const matches = [...this.state.products.values()].filter((product) => handles.has(product.handle)).map((product) => ({ handle: product.handle }))
      return [matches, []]
    }
    if (normalized.includes('FROM media') || normalized.includes('FROM media_derivatives')) return [[], []]
    throw new Error(`Unexpected fake pool SQL: ${normalized}`)
  }

  async getConnection(): Promise<FakeConnection> {
    return new FakeConnection(this.state)
  }
}

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mausam-catalogue-test-'))
  const sourceDir = path.join(root, 'source')
  const uploadsDir = path.join(root, 'uploads')
  await mkdir(sourceDir, { recursive: true })
  return { root, sourceDir, uploadsDir }
}

async function exists(filePath: string): Promise<boolean> {
  try { await access(filePath); return true } catch { return false }
}

const noImages: readonly ReviewedProductImage[] = []

test('CLI defaults to read-only and requires an exact database match outside live mode', () => {
  const target = 'a'.repeat(64)
  assert.deepEqual(parseCommandOptions([]), { apply: false, expectedDatabase: undefined, expectedTarget: undefined, help: false })
  assert.deepEqual(parseCommandOptions(['--apply', `--expected-database=${DB_NAME}`, `--expected-target=${target}`]), {
    apply: true, expectedDatabase: DB_NAME, expectedTarget: target, help: false,
  })
  assert.throws(() => parseCommandOptions(['--apply']), /requires --expected-database/i)
  assert.throws(() => parseCommandOptions(['--apply', `--expected-database=${DB_NAME}`]), /requires --expected-target/i)
  assert.throws(() => parseCommandOptions([`--expected-database=${DB_NAME}`]), /only valid with --apply/i)
  assert.throws(() => parseCommandOptions([`--expected-target=${target}`]), /only valid with --apply/i)
  assert.throws(() => validateApplyConfiguration('live', DB_NAME, DB_NAME, target, target), /APP_MODE=live/)
  assert.throws(() => validateApplyConfiguration('test', DB_NAME, 'different', target, target), /does not match DB_NAME/i)
  assert.throws(() => validateApplyConfiguration('preview', DB_NAME, DB_NAME, target, 'b'.repeat(64)), /target fingerprint/i)
  assert.doesNotThrow(() => validateApplyConfiguration('preview', DB_NAME, DB_NAME, target, target))
})

test('apply confirmation binds the database name to its configured server target', () => {
  const target = '5'.repeat(64)
  const parsed = parseCommandOptions(['--apply', `--expected-database=${DB_NAME}`, `--expected-target=${target}`])
  assert.deepEqual(parsed, {
    apply: true, expectedDatabase: DB_NAME, expectedTarget: target, help: false,
  })
  const development = databaseTargetFingerprint({ host: 'srv2201.hstgr.io', port: 3306, name: DB_NAME })
  const production = databaseTargetFingerprint({ host: 'db.production.example', port: 3306, name: DB_NAME })
  assert.notEqual(development, production)
  assert.throws(() => validateApplyConfiguration('preview', DB_NAME, DB_NAME, development, production), /target fingerprint/i)
})

test('dry-run plans products without database writes or upload-directory creation', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const pool = new FakePool()
  const report = await runCatalogueImport({
    pool: pool as never, uploadsDir: paths.uploadsDir, sourceDir: paths.sourceDir,
    apply: false, products: [definition('one')], images: noImages,
  })
  assert.equal(report.dryRun, true)
  assert.equal(report.plannedProducts, 1)
  assert.equal(report.importedProducts, 0)
  assert.equal(pool.state.writes, 0)
  assert.equal(await exists(paths.uploadsDir), false)
})

test('a single-product dry run validates only that product against the default reviewed image manifest', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const pool = new FakePool()
  const product = catalogueManifest[0]
  assert.ok(product)

  const report = await runCatalogueImport({
    pool: pool as never,
    uploadsDir: paths.uploadsDir,
    sourceDir: path.resolve('Products'),
    apply: false,
    products: [product],
  })

  assert.equal(report.totalProducts, 1)
  assert.equal(report.plannedProducts, 1)
  assert.equal(report.conflictProducts, 0)
  assert.equal(pool.state.writes, 0)
})

test('the reviewed 24-product catalogue and all included image hashes pass a full read-only preflight', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const pool = new FakePool()
  const report = await runCatalogueImport({
    pool: pool as never,
    uploadsDir: paths.uploadsDir,
    sourceDir: path.resolve('Products'),
    apply: false,
  })
  assert.equal(report.totalProducts, 24)
  assert.equal(report.totalVariants, 39)
  assert.equal(report.acceptedImageCount, 46)
  assert.equal(report.excludedImageCount, 43)
  assert.equal(report.plannedProducts, 24)
  assert.equal(report.conflictProducts, 0)
  assert.equal(report.failedProducts, 0)
  assert.equal(report.sourceImageBytes > 0, true)
  assert.equal(report.optimizedImageBytes > 0, true)
  assert.equal(pool.state.writes, 0)
  assert.equal(await exists(paths.uploadsDir), false)
})

test('apply refuses a database name that does not exactly match the connected database', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const pool = new FakePool()
  await assert.rejects(runCatalogueImport({
    pool: pool as never, uploadsDir: paths.uploadsDir, sourceDir: paths.sourceDir,
    apply: true, expectedDatabase: 'mausam_other_test', products: [definition('one')], images: noImages,
  }), /database name/i)
  assert.equal(pool.state.writes, 0)
  assert.equal(pool.state.products.size, 0)
})

test('apply stops when another catalogue import owns the advisory lock', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const pool = new FakePool()
  pool.state.lockResult = 0
  await assert.rejects(runCatalogueImport({
    pool: pool as never, uploadsDir: paths.uploadsDir, sourceDir: paths.sourceDir,
    apply: true, expectedDatabase: DB_NAME, products: [definition('one')], images: noImages,
  }), /advisory lock/i)
  assert.equal(pool.state.writes, 0)
})

test('catalogue handles are deterministic, readable, and independent of product display copy', () => {
  assert.equal(catalogueProductHandle('Baby Shower Gift Bouquet'), 'mausam-baby-shower-gift-bouquet')
  assert.equal(catalogueProductHandle('Baby Shower Gift Bouquet'), catalogueProductHandle('Baby Shower Gift Bouquet'))
  assert.notEqual(catalogueProductHandle('Baby Shower Gift Bouquet'), catalogueProductHandle('Blooming Roses'))
})

test('an occupied base handle imports under a stable catalogue suffix without changing its owner', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const pool = new FakePool()
  pool.state.products.set('existing-owner', { id: 'existing-owner', handle: 'mausam-one', title: 'Existing merchant product' })
  const report = await runCatalogueImport({
    pool: pool as never, uploadsDir: paths.uploadsDir, sourceDir: paths.sourceDir,
    apply: true, expectedDatabase: DB_NAME, products: [definition('one')], images: noImages,
  })
  assert.equal(report.importedProducts, 1)
  assert.equal(report.conflictProducts, 0)
  assert.deepEqual(report.importedHandles, [{ sourceKey: 'one', handle: 'mausam-one-catalogue' }])
  assert.equal(pool.state.products.get('existing-owner')?.title, 'Existing merchant product')
  assert.equal([...pool.state.products.values()].some((product) => product.handle === 'mausam-one-catalogue'), true)
})

test('product transaction rolls back when a row insert fails', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const pool = new FakePool()
  const product = definition('one')
  pool.state.failProductIds.add(catalogueProductId(product.sourceKey))
  const report = await runCatalogueImport({
    pool: pool as never, uploadsDir: paths.uploadsDir, sourceDir: paths.sourceDir,
    apply: true, expectedDatabase: DB_NAME, products: [product], images: noImages,
  })
  assert.equal(report.failedProducts, 1)
  assert.equal(pool.state.products.size, 0)
  assert.equal(pool.state.ledger.size, 0)
  assert.equal(pool.state.eventOrder.includes('rollback'), true)
})

test('matching ledger reruns skip products and preserve merchant edits', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const pool = new FakePool()
  const product = definition('one')
  const options = { pool: pool as never, uploadsDir: paths.uploadsDir, sourceDir: paths.sourceDir, apply: true, expectedDatabase: DB_NAME, products: [product], images: noImages }
  const first = await runCatalogueImport(options)
  assert.equal(first.importedProducts, 1)
  const imported = [...pool.state.products.values()][0]
  assert.ok(imported)
  imported.title = 'Merchant-edited title'
  const writesBeforeRerun = pool.state.writes
  const second = await runCatalogueImport(options)
  assert.equal(second.skippedProducts, 1)
  assert.equal(pool.state.writes, writesBeforeRerun)
  assert.equal(pool.state.products.get(imported.id)?.title, 'Merchant-edited title')
})

test('a matching ledger rerun repairs only a missing immutable derivative file', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const sourceBytes = Buffer.from('reviewed source bytes')
  await writeFile(path.join(paths.sourceDir, 'image.jpg'), sourceBytes)
  const sourceHash = createHash('sha256').update(sourceBytes).digest('hex')
  const product = definition('one')
  const image: ReviewedProductImage = {
    relativePath: 'image.jpg', sha256: sourceHash, disposition: 'include', productSourceKey: 'one',
    altText: 'A product image', position: 0, isCover: true,
  }
  const digest = (value: string) => createHash('sha256').update(value).digest('hex')
  const optimizer = async () => ({
    sourceFormat: 'jpeg' as const, sourceWidth: 80, sourceHeight: 100,
    canonical: { kind: 'canonical' as const, buffer: Buffer.from('canonical'), width: 80, height: 100, byteSize: 9, sha256: digest('canonical'), mimeType: 'image/webp' as const },
    card: { kind: 'card' as const, buffer: Buffer.from('card'), width: 80, height: 100, byteSize: 4, sha256: digest('card'), mimeType: 'image/webp' as const },
    thumbnail: { kind: 'thumbnail' as const, buffer: Buffer.from('thumb'), width: 80, height: 100, byteSize: 5, sha256: digest('thumb'), mimeType: 'image/webp' as const },
  })
  const pool = new FakePool()
  const writtenKeys: string[] = []
  const options = {
    pool: pool as never, uploadsDir: paths.uploadsDir, sourceDir: paths.sourceDir,
    apply: true, expectedDatabase: DB_NAME, products: [product], images: [image], optimizeImage: optimizer,
    writeUpload: async (root: string, key: string, bytes: Buffer) => {
      writtenKeys.push(key)
      await writeImmutableUpload(root, key, bytes)
    },
  }
  const first = await runCatalogueImport(options)
  assert.equal(first.importedProducts, 1)
  const missingKey = writtenKeys[0]
  assert.ok(missingKey)
  const missingPath = path.join(paths.uploadsDir, ...missingKey.split('/'))
  await unlink(missingPath)
  const imported = [...pool.state.products.values()][0]
  assert.ok(imported)
  imported.title = 'Merchant-edited title'
  const writesBeforeRepair = pool.state.writes

  const dryRun = await runCatalogueImport({ ...options, apply: false })
  assert.equal(dryRun.missingStorageKeys.includes(missingKey), true)
  assert.equal(pool.state.writes, writesBeforeRepair)
  assert.equal(await exists(missingPath), false)

  const rerun = await runCatalogueImport(options)

  assert.equal(rerun.repairedFiles, 1)
  assert.equal(rerun.skippedProducts, 1)
  assert.equal(rerun.importedProducts, 0)
  assert.equal(pool.state.writes, writesBeforeRepair)
  assert.equal(pool.state.products.get(imported.id)?.title, 'Merchant-edited title')
  assert.equal(await exists(missingPath), true)
})

test('a matching ledger rerun reports a modified derivative as conflict and never overwrites it', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const sourceBytes = Buffer.from('reviewed source bytes')
  await writeFile(path.join(paths.sourceDir, 'image.jpg'), sourceBytes)
  const sourceHash = createHash('sha256').update(sourceBytes).digest('hex')
  const product = definition('one')
  const image: ReviewedProductImage = {
    relativePath: 'image.jpg', sha256: sourceHash, disposition: 'include', productSourceKey: 'one',
    altText: 'A product image', position: 0, isCover: true,
  }
  const digest = (value: string) => createHash('sha256').update(value).digest('hex')
  const optimizer = async () => ({
    sourceFormat: 'jpeg' as const, sourceWidth: 80, sourceHeight: 100,
    canonical: { kind: 'canonical' as const, buffer: Buffer.from('canonical'), width: 80, height: 100, byteSize: 9, sha256: digest('canonical'), mimeType: 'image/webp' as const },
    card: { kind: 'card' as const, buffer: Buffer.from('card'), width: 80, height: 100, byteSize: 4, sha256: digest('card'), mimeType: 'image/webp' as const },
    thumbnail: { kind: 'thumbnail' as const, buffer: Buffer.from('thumb'), width: 80, height: 100, byteSize: 5, sha256: digest('thumb'), mimeType: 'image/webp' as const },
  })
  const pool = new FakePool()
  const writtenKeys: string[] = []
  const options = {
    pool: pool as never, uploadsDir: paths.uploadsDir, sourceDir: paths.sourceDir,
    apply: true, expectedDatabase: DB_NAME, products: [product], images: [image], optimizeImage: optimizer,
    writeUpload: async (root: string, key: string, bytes: Buffer) => {
      writtenKeys.push(key)
      await writeImmutableUpload(root, key, bytes)
    },
  }
  const first = await runCatalogueImport(options)
  assert.equal(first.importedProducts, 1)
  const key = writtenKeys[0]
  assert.ok(key)
  const filePath = path.join(paths.uploadsDir, ...key.split('/'))
  const modifiedBytes = Buffer.from('merchant or external file change')
  await writeFile(filePath, modifiedBytes)
  const writesBeforeRerun = pool.state.writes

  const rerun = await runCatalogueImport(options)

  assert.equal(rerun.conflictProducts, 1)
  assert.equal(rerun.skippedProducts, 0)
  assert.equal(pool.state.writes, writesBeforeRerun)
  assert.deepEqual(await readFile(filePath), modifiedBytes)
})

test('changed manifest source is reported as a conflict and does not overwrite an imported product', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const pool = new FakePool()
  const product = definition('one')
  const common = { pool: pool as never, uploadsDir: paths.uploadsDir, sourceDir: paths.sourceDir, apply: true, expectedDatabase: DB_NAME, images: noImages }
  await runCatalogueImport({ ...common, products: [product] })
  const changed = { ...product, description: 'Changed source description' }
  const report = await runCatalogueImport({ ...common, products: [changed] })
  assert.equal(report.conflictProducts, 1)
  assert.equal([...pool.state.products.values()][0]?.title, product.title)
})

test('an ambiguous commit is reconciled from the import ledger without deleting files', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const pool = new FakePool()
  pool.state.commitThrowsAfterApply = true
  const report = await runCatalogueImport({
    pool: pool as never, uploadsDir: paths.uploadsDir, sourceDir: paths.sourceDir,
    apply: true, expectedDatabase: DB_NAME, products: [definition('one')], images: noImages,
  })
  assert.equal(report.recoveredProducts, 1)
  assert.equal(report.failedProducts, 0)
  assert.equal(pool.state.products.size, 1)
  assert.equal(pool.state.ledger.size, 1)
})

test('a failed product can be retried while already-imported products remain untouched', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const pool = new FakePool()
  const products = [definition('one'), definition('two')]
  pool.state.failOnceProductIds.add(catalogueProductId('two'))
  const options = { pool: pool as never, uploadsDir: paths.uploadsDir, sourceDir: paths.sourceDir, apply: true, expectedDatabase: DB_NAME, products, images: noImages }
  const first = await runCatalogueImport(options)
  assert.equal(first.importedProducts, 1)
  assert.equal(first.failedProducts, 1)
  const second = await runCatalogueImport(options)
  assert.equal(second.importedProducts, 1)
  assert.equal(second.skippedProducts, 1)
  assert.equal(second.failedProducts, 0)
  assert.equal(pool.state.products.size, 2)
  assert.equal(pool.state.ledger.size, 2)
})

test('source images are hash-checked and immutable derivatives are written before product transactions', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const sourceBytes = Buffer.from('reviewed source bytes')
  await writeFile(path.join(paths.sourceDir, 'image.jpg'), sourceBytes)
  const sourceHash = createHash('sha256').update(sourceBytes).digest('hex')
  const product = definition('one')
  const image: ReviewedProductImage = {
    relativePath: 'image.jpg', sha256: sourceHash, disposition: 'include', productSourceKey: 'one',
    altText: 'A product image', position: 0, isCover: true,
  }
  const pool = new FakePool()
  const digest = (value: string) => createHash('sha256').update(value).digest('hex')
  const optimizer = async () => ({
    sourceFormat: 'jpeg' as const, sourceWidth: 80, sourceHeight: 100,
    canonical: { kind: 'canonical' as const, buffer: Buffer.from('canonical'), width: 80, height: 100, byteSize: 9, sha256: digest('canonical'), mimeType: 'image/webp' as const },
    card: { kind: 'card' as const, buffer: Buffer.from('card'), width: 80, height: 100, byteSize: 4, sha256: digest('card'), mimeType: 'image/webp' as const },
    thumbnail: { kind: 'thumbnail' as const, buffer: Buffer.from('thumb'), width: 80, height: 100, byteSize: 5, sha256: digest('thumb'), mimeType: 'image/webp' as const },
  })
  const report = await runCatalogueImport({
    pool: pool as never, uploadsDir: paths.uploadsDir, sourceDir: paths.sourceDir,
    apply: true, expectedDatabase: DB_NAME, products: [product], images: [image],
    optimizeImage: optimizer, writeUpload: async (_root, key, bytes) => { pool.state.eventOrder.push('file'); pool.state.files.set(key, bytes) },
  })
  assert.equal(report.importedImages, 1)
  assert.ok(pool.state.eventOrder.indexOf('file') >= 0)
  assert.ok(pool.state.eventOrder.indexOf('file') < pool.state.eventOrder.indexOf('begin'))
  assert.equal(pool.state.files.size, 3)
})

test('failed upload attempts are not reported as orphan files when no file exists', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  const sourceBytes = Buffer.from('reviewed source bytes')
  await writeFile(path.join(paths.sourceDir, 'image.jpg'), sourceBytes)
  const sourceHash = createHash('sha256').update(sourceBytes).digest('hex')
  const product = definition('one')
  const image: ReviewedProductImage = {
    relativePath: 'image.jpg', sha256: sourceHash, disposition: 'include', productSourceKey: 'one',
    altText: 'A product image', position: 0, isCover: true,
  }
  const digest = (value: string) => createHash('sha256').update(value).digest('hex')
  const optimizer = async () => ({
    sourceFormat: 'jpeg' as const, sourceWidth: 80, sourceHeight: 100,
    canonical: { kind: 'canonical' as const, buffer: Buffer.from('canonical'), width: 80, height: 100, byteSize: 9, sha256: digest('canonical'), mimeType: 'image/webp' as const },
    card: { kind: 'card' as const, buffer: Buffer.from('card'), width: 80, height: 100, byteSize: 4, sha256: digest('card'), mimeType: 'image/webp' as const },
    thumbnail: { kind: 'thumbnail' as const, buffer: Buffer.from('thumb'), width: 80, height: 100, byteSize: 5, sha256: digest('thumb'), mimeType: 'image/webp' as const },
  })
  const pool = new FakePool()
  const report = await runCatalogueImport({
    pool: pool as never, uploadsDir: paths.uploadsDir, sourceDir: paths.sourceDir,
    apply: true, expectedDatabase: DB_NAME, products: [product], images: [image], optimizeImage: optimizer,
    writeUpload: async () => { throw Object.assign(new Error('disk write failed before creating file'), { code: 'ENOSPC' }) },
  })
  assert.equal(report.failedProducts, 1)
  assert.equal(report.orphanStorageKeys.length, 0)
  assert.equal(report.unresolvedStorageKeys.length, 0)
  assert.equal(await exists(paths.uploadsDir), false)

  const pathsWithFiles = await fixture()
  t.after(() => rm(pathsWithFiles.root, { recursive: true, force: true }))
  await writeFile(path.join(pathsWithFiles.sourceDir, 'image.jpg'), sourceBytes)
  const poolWithFiles = new FakePool()
  poolWithFiles.state.failProductIds.add(catalogueProductId(product.sourceKey))
  const reportWithFiles = await runCatalogueImport({
    pool: poolWithFiles as never, uploadsDir: pathsWithFiles.uploadsDir, sourceDir: pathsWithFiles.sourceDir,
    apply: true, expectedDatabase: DB_NAME, products: [product], images: [image], optimizeImage: optimizer,
  })
  assert.equal(reportWithFiles.failedProducts, 1)
  assert.equal(reportWithFiles.orphanStorageKeys.length, 3)
  assert.equal(reportWithFiles.unresolvedStorageKeys.length, 0)
})

test('changed image bytes fail closed before files or database rows are written', async (t) => {
  const paths = await fixture()
  t.after(() => rm(paths.root, { recursive: true, force: true }))
  await writeFile(path.join(paths.sourceDir, 'image.jpg'), Buffer.from('new different bytes'))
  const product = definition('one')
  const pool = new FakePool()
  let fileWrites = 0
  const report = await runCatalogueImport({
    pool: pool as never, uploadsDir: paths.uploadsDir, sourceDir: paths.sourceDir,
    apply: true, expectedDatabase: DB_NAME, products: [product],
    images: [{ relativePath: 'image.jpg', sha256: 'a'.repeat(64), disposition: 'include', productSourceKey: 'one', altText: 'Product image', position: 0, isCover: true }],
    writeUpload: async () => { fileWrites++ },
  })
  assert.equal(report.conflictProducts, 1)
  assert.equal(fileWrites, 0)
  assert.equal(pool.state.writes, 0)
})
