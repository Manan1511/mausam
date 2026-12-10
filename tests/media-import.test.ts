import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import sharp from 'sharp'
import type { Pool, PoolConnection } from '../server/db/pool.ts'
import type { MediaObjectStorage } from '../server/media/objectStorage.ts'
import { runSupabaseMediaImport } from '../server/migration/mediaImport.ts'

class MediaImportPool {
  schema = 'mausam'
  readonly writes: string[] = []
  readonly referenceUpdates: Array<{ sql: string; values: unknown[] }> = []
  readonly contentUpdates: Array<{ sql: string; values: unknown[] }> = []
  constructor(
    readonly media: Array<Record<string, unknown>>,
    readonly derivatives: Array<Record<string, unknown>> = [],
    readonly contentRecords: Array<Record<string, unknown>> = [],
  ) {}

  async query<T = unknown>(sql: string): Promise<[T, undefined]> {
    if (sql.includes('FROM media_derivatives ORDER BY id')) return [this.derivatives as T, undefined]
    if (sql.includes('FROM media ORDER BY id')) return [this.media as T, undefined]
    if (sql.includes('FROM content_records ORDER BY')) return [this.contentRecords as T, undefined]
    throw new Error(`Unexpected pool query: ${sql}`)
  }

  async getConnection(): Promise<PoolConnection> {
    const writes = this.writes
    const referenceUpdates = this.referenceUpdates
    const contentUpdates = this.contentUpdates
    const contentRecords = this.contentRecords
    return {
      async beginTransaction() {},
      async commit() {},
      async rollback() {},
      release() {},
      async query<T = unknown>(sql: string, values?: readonly unknown[]): Promise<[T, undefined]> {
        writes.push(sql)
        if (/^UPDATE (media|media_derivatives) SET public_url/.test(sql)) {
          referenceUpdates.push({ sql, values: [...(values ?? [])] })
        }
        if (/^UPDATE content_records SET payload_json/.test(sql)) {
          contentUpdates.push({ sql, values: [...(values ?? [])] })
        }
        if (sql.includes('FROM content_records ORDER BY')) return [contentRecords as T, undefined]
        if (/^SELECT .* FROM (content_records|site_settings|orders|products|order_items)/.test(sql)) return [[] as T, undefined]
        return [{ affectedRows: 1 } as T, undefined]
      },
      async execute<T = unknown>(sql: string) { return this.query<T>(sql) },
    }
  }

  async execute<T = unknown>(sql: string) { return this.query<T>(sql) }
  async end() {}
}

class MemoryStorage implements MediaObjectStorage {
  readonly objects = new Map<string, Buffer>()
  publicUrl(key: string): string { return `https://mausam.supabase.co/storage/v1/object/public/mausam-media/${key}` }
  async uploadImmutable(key: string, contents: Buffer): Promise<void> {
    const existing = this.objects.get(key)
    if (existing && !existing.equals(contents)) throw new Error('immutable conflict')
    this.objects.set(key, Buffer.from(contents))
  }
  async download(key: string): Promise<Buffer | null> { return this.objects.get(key) ?? null }
  async verifyPublic(): Promise<boolean> { return true }
  async remove(keys: readonly string[]): Promise<void> { for (const key of keys) this.objects.delete(key) }
}

test('media import verifies image metadata, storage bytes, and public reads before switching references', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mausam-media-migration-'))
  try {
    const bytes = await sharp({ create: { width: 4, height: 3, channels: 3, background: '#efc6c6' } }).webp().toBuffer()
    await mkdir(path.join(root, 'uploads'), { recursive: true })
    await writeFile(path.join(root, 'uploads', 'legacy.webp'), bytes)
    const pool = new MediaImportPool([{
      id: 'media-1', storage_key: 'uploads/legacy.webp', public_url: '/uploads/uploads/legacy.webp',
      mime_type: 'image/webp', width: 4, height: 3, byte_size: bytes.length, is_bundled: 0,
    }])
    const storage = new MemoryStorage()

    const dryRun = await runSupabaseMediaImport(pool as unknown as Pool, root, storage, false)
    assert.equal(dryRun.trackedObjects, 1)
    assert.equal(dryRun.verifiedObjects, 0)
    assert.equal(storage.objects.size, 0)

    const applied = await runSupabaseMediaImport(pool as unknown as Pool, root, storage, true)
    assert.equal(applied.verifiedObjects, 1)
    assert.equal(applied.issues.length, 0)
    assert.equal(storage.objects.get('uploads/legacy.webp')?.equals(bytes), true)
    assert.ok(pool.writes.some((sql) => sql.includes('UPDATE media SET public_url')))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('media import deduplicates canonical media and derivative rows and rewrites both references', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mausam-media-duplicate-canonical-'))
  try {
    const bytes = await sharp({ create: { width: 4, height: 3, channels: 3, background: '#efc6c6' } }).webp().toBuffer()
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const storageKey = 'catalogue/product-webp-v1/media-1/canonical.webp'
    const oldUrl = `/uploads/${storageKey}`
    await mkdir(path.join(root, 'catalogue', 'product-webp-v1', 'media-1'), { recursive: true })
    await writeFile(path.join(root, ...storageKey.split('/')), bytes)
    const pool = new MediaImportPool([{
      id: 'media-1', storage_key: storageKey, public_url: oldUrl,
      mime_type: 'image/webp', width: 4, height: 3, byte_size: bytes.length, is_bundled: 0,
    }], [{
      id: 'derivative-1', media_id: 'media-1', derivative_kind: 'canonical', storage_key: storageKey,
      public_url: oldUrl, mime_type: 'image/webp', width: 4, height: 3, byte_size: bytes.length, sha256,
    }], [{ content_key: 'homepage', payload_json: JSON.stringify({ hero: { image: oldUrl } }) }])
    const storage = new MemoryStorage()

    const dryRun = await runSupabaseMediaImport(pool as unknown as Pool, root, storage, false)
    assert.equal(dryRun.trackedObjects, 1)
    assert.deepEqual(dryRun.missingFiles, [])
    assert.deepEqual(dryRun.conflicts, [])
    assert.deepEqual(dryRun.orphanFiles, [])

    const applied = await runSupabaseMediaImport(pool as unknown as Pool, root, storage, true)
    assert.equal(applied.uploadedObjects, 1)
    assert.equal(applied.verifiedObjects, 1)
    assert.deepEqual(applied.issues, [])
    assert.equal(storage.objects.get(storageKey)?.equals(bytes), true)
    assert.deepEqual(pool.referenceUpdates.map((update) => update.sql.match(/^UPDATE (media_derivatives|media) SET/)?.[1]).sort(), [
      'media', 'media_derivatives',
    ])
    assert.ok(pool.referenceUpdates.every((update) => update.values[0] === storage.publicUrl(storageKey)))
    assert.equal(pool.contentUpdates.length, 1)
    assert.equal(pool.contentUpdates[0]?.values[1], 'homepage')
    assert.equal(JSON.parse(String(pool.contentUpdates[0]?.values[0])).hero.image, storage.publicUrl(storageKey))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('media import refuses a missing tracked image without uploading or changing database URLs', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mausam-media-missing-'))
  try {
    const pool = new MediaImportPool([{
      id: 'media-1', storage_key: 'catalogue/missing.webp', public_url: '/uploads/catalogue/missing.webp',
      mime_type: 'image/webp', width: 10, height: 10, byte_size: 100, is_bundled: 0,
    }])
    const storage = new MemoryStorage()
    const report = await runSupabaseMediaImport(pool as unknown as Pool, root, storage, true)
    assert.deepEqual(report.missingFiles, ['catalogue/missing.webp'])
    assert.equal(storage.objects.size, 0)
    assert.equal(pool.writes.length, 0)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('media import stops on derivative checksum mismatch', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mausam-media-checksum-'))
  try {
    const bytes = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#c9d8ca' } }).webp().toBuffer()
    await mkdir(path.join(root, 'catalogue'), { recursive: true })
    await writeFile(path.join(root, 'catalogue', 'derivative.webp'), bytes)
    const pool = new MediaImportPool([], [{
      id: 'derivative-1', storage_key: 'catalogue/derivative.webp', public_url: '/uploads/catalogue/derivative.webp',
      mime_type: 'image/webp', width: 2, height: 2, byte_size: bytes.length, sha256: '0'.repeat(64),
    }])
    const storage = new MemoryStorage()
    const report = await runSupabaseMediaImport(pool as unknown as Pool, root, storage, true)
    assert.equal(report.conflicts[0]?.code, 'SHA256_MISMATCH')
    assert.equal(storage.objects.size, 0)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
