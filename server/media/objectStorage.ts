import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import type { SupabaseStorageConfig } from '../config.js'

export interface MediaObjectStorage {
  publicUrl(key: string): string
  uploadImmutable(key: string, contents: Buffer, contentType: string): Promise<void>
  download(key: string): Promise<Buffer | null>
  verifyPublic?(key: string, expectedSha256: string): Promise<boolean>
  remove(keys: readonly string[]): Promise<void>
}

export function validateStorageObjectKey(key: string): string {
  if (!key || key.startsWith('/') || key.includes('\\') || key.includes('\0') || /[?#]/.test(key)) {
    throw new TypeError('Storage object key must be a safe relative path.')
  }
  const segments = key.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..' || /^[a-z]:$/i.test(segment))) {
    throw new TypeError('Storage object key contains an unsafe path segment.')
  }
  return segments.join('/')
}

export function makePublicStorageUrl(projectUrl: string, bucket: string, key: string): string {
  const safeKey = validateStorageObjectKey(key)
  const path = safeKey.split('/').map(encodeURIComponent).join('/')
  return `${projectUrl.replace(/\/$/, '')}/storage/v1/object/public/${encodeURIComponent(bucket)}/${path}`
}

function digest(contents: Buffer): string {
  return createHash('sha256').update(contents).digest('hex')
}

function isMissingObject(error: { statusCode?: string; name?: string; message?: string }): boolean {
  return error.statusCode === '404' || error.name === 'NotFoundError' || /object not found/i.test(error.message ?? '')
}

export function createSupabaseObjectStorage(config: SupabaseStorageConfig): MediaObjectStorage {
  const client = createClient(config.url, config.secretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  })
  const bucket = client.storage.from(config.bucket)

  return {
    publicUrl(key) {
      return makePublicStorageUrl(config.url, config.bucket, key)
    },
    async download(key) {
      const safeKey = validateStorageObjectKey(key)
      const { data, error } = await bucket.download(safeKey)
      if (error) {
        if (isMissingObject(error)) return null
        throw error
      }
      return Buffer.from(await data.arrayBuffer())
    },
    async verifyPublic(key, expectedSha256) {
      const response = await fetch(this.publicUrl(key), { cache: 'no-store', redirect: 'error' })
      if (!response.ok) return false
      const contents = Buffer.from(await response.arrayBuffer())
      return digest(contents) === expectedSha256
    },
    async uploadImmutable(key, contents, contentType) {
      const safeKey = validateStorageObjectKey(key)
      if (!Buffer.isBuffer(contents) || contents.length === 0) throw new TypeError('Storage upload must contain image bytes.')
      const { error } = await bucket.upload(safeKey, contents, {
        contentType,
        cacheControl: '31536000',
        upsert: false,
      })
      if (!error) return

      let existing: Buffer | null
      try {
        existing = await this.download(safeKey)
      } catch {
        throw error
      }
      if (existing && digest(existing) === digest(contents)) return
      if (existing) throw new Error(`Immutable Supabase object conflicts with existing content: ${safeKey}`)
      throw error
    },
    async remove(keys) {
      const safeKeys = [...new Set(keys.map(validateStorageObjectKey))]
      if (!safeKeys.length) return
      const { error } = await bucket.remove(safeKeys)
      if (error) throw error
    },
  }
}
