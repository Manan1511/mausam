import { createHash } from 'node:crypto'
import { lstat, readdir, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import type { Pool, RowDataPacket } from '../db/pool.js'
import type { MediaObjectStorage } from '../media/objectStorage.js'
import { validateStorageObjectKey } from '../media/objectStorage.js'

const MAX_IMAGE_BYTES = 50 * 1024 * 1024
const CONTENT_FIELDS = [
  ['content_records', 'content_key', 'payload_json'],
  ['site_settings', 'setting_key', 'value_json'],
  ['orders', 'id', 'items_snapshot'],
] as const

interface MediaRow extends RowDataPacket {
  id: string
  storage_key: string
  public_url: string
  mime_type: string
  width: number | string | null
  height: number | string | null
  byte_size: number | string
  is_bundled: number | string
}

interface DerivativeRow extends RowDataPacket {
  id: string
  storage_key: string
  public_url: string
  mime_type: string
  width: number | string
  height: number | string
  byte_size: number | string
  sha256: string
}

type MediaTable = 'media' | 'media_derivatives'

interface ObjectReference {
  table: MediaTable
  id: string
}

interface ObjectToImport {
  storageKey: string
  oldUrls: string[]
  mimeType: string
  expectedWidth: number | null
  expectedHeight: number | null
  expectedBytes: number | null
  expectedSha256: string | null
  references: ObjectReference[]
}

export interface MediaImportIssue {
  storageKey: string
  code: string
}

export interface MediaImportReport {
  dryRun: boolean
  trackedObjects: number
  uploadedObjects: number
  verifiedObjects: number
  missingFiles: string[]
  orphanFiles: string[]
  conflicts: MediaImportIssue[]
  issues: MediaImportIssue[]
}

function hash(contents: Buffer): string {
  return createHash('sha256').update(contents).digest('hex')
}

function resultRows<T>(result: unknown): T[] {
  return Array.isArray(result) ? result as T[] : []
}

function optionalNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null
}

function optionalPositiveNumber(value: number | string | null | undefined): number | null {
  const parsed = optionalNumber(value)
  return parsed && parsed > 0 ? parsed : null
}

function detectedMime(format: string | undefined): string | null {
  switch (format) {
    case 'jpeg': return 'image/jpeg'
    case 'png': return 'image/png'
    case 'webp': return 'image/webp'
    case 'gif': return 'image/gif'
    case 'avif': return 'image/avif'
    case 'tiff': return 'image/tiff'
    case 'heif': return 'image/heif'
    default: return null
  }
}

async function walkUploads(root: string): Promise<{ files: Set<string>; unsafe: string[] }> {
  const absoluteRoot = await realpath(root)
  const files = new Set<string>()
  const unsafe: string[] = []
  const walk = async (directory: string, relative: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const relativePath = relative ? `${relative}/${entry.name}` : entry.name
      const absolutePath = path.join(directory, entry.name)
      if (entry.isSymbolicLink()) {
        unsafe.push(relativePath)
      } else if (entry.isDirectory()) {
        await walk(absolutePath, relativePath)
      } else if (entry.isFile()) {
        files.add(relativePath.replaceAll(path.sep, '/'))
      } else {
        unsafe.push(relativePath)
      }
    }
  }
  await walk(absoluteRoot, '')
  return { files, unsafe }
}

async function readSafeImage(root: string, storageKey: string): Promise<{ bytes: Buffer; mimeType: string; width: number; height: number }> {
  const key = validateStorageObjectKey(storageKey)
  const rootPath = await realpath(root)
  let current = rootPath
  for (const segment of key.split('/')) {
    current = path.join(current, segment)
    const info = await lstat(current)
    if (info.isSymbolicLink()) throw new TypeError('SYMLINK_NOT_ALLOWED')
  }
  const resolved = await realpath(current)
  const relative = path.relative(rootPath, resolved)
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new TypeError('PATH_OUTSIDE_UPLOADS')
  }
  const info = await lstat(resolved)
  if (!info.isFile()) throw new TypeError('NOT_A_REGULAR_FILE')
  if (info.size < 1 || info.size > MAX_IMAGE_BYTES) throw new TypeError('INVALID_FILE_SIZE')
  const bytes = await readFile(resolved)
  const metadata = await sharp(bytes, { limitInputPixels: 100_000_000 }).metadata()
  const mimeType = detectedMime(metadata.format)
  if (!mimeType || !metadata.width || !metadata.height) throw new TypeError('UNSUPPORTED_OR_INVALID_IMAGE')
  return { bytes, mimeType, width: metadata.width, height: metadata.height }
}

function collectObjects(media: readonly MediaRow[], derivatives: readonly DerivativeRow[]): ObjectToImport[] {
  const objects: Array<{
    storageKey: string
    oldUrl: string
    mimeType: string
    expectedWidth: number | null
    expectedHeight: number | null
    expectedBytes: number | null
    expectedSha256: string | null
    table: MediaTable
    id: string
  }> = []
  for (const row of media) {
    if (Number(row.is_bundled) === 1 || row.storage_key.startsWith('bundled:')) continue
    objects.push({
      table: 'media', id: row.id, storageKey: row.storage_key, oldUrl: row.public_url, mimeType: row.mime_type,
      expectedWidth: optionalPositiveNumber(row.width), expectedHeight: optionalPositiveNumber(row.height),
      expectedBytes: optionalPositiveNumber(row.byte_size), expectedSha256: null,
    })
  }
  for (const row of derivatives) {
    objects.push({
      table: 'media_derivatives', id: row.id, storageKey: row.storage_key, oldUrl: row.public_url, mimeType: row.mime_type,
      expectedWidth: optionalPositiveNumber(row.width), expectedHeight: optionalPositiveNumber(row.height),
      expectedBytes: optionalPositiveNumber(row.byte_size), expectedSha256: row.sha256,
    })
  }
  const byKey = new Map<string, ObjectToImport>()
  for (const object of objects) {
    validateStorageObjectKey(object.storageKey)
    const previous = byKey.get(object.storageKey)
    if (!previous) {
      byKey.set(object.storageKey, {
        storageKey: object.storageKey,
        oldUrls: object.oldUrl ? [object.oldUrl] : [],
        mimeType: object.mimeType,
        expectedWidth: object.expectedWidth,
        expectedHeight: object.expectedHeight,
        expectedBytes: object.expectedBytes,
        expectedSha256: object.expectedSha256,
        references: [{ table: object.table, id: object.id }],
      })
      continue
    }

    const metadataConflicts = previous.mimeType !== object.mimeType ||
      (previous.expectedWidth !== null && object.expectedWidth !== null && previous.expectedWidth !== object.expectedWidth) ||
      (previous.expectedHeight !== null && object.expectedHeight !== null && previous.expectedHeight !== object.expectedHeight) ||
      (previous.expectedBytes !== null && object.expectedBytes !== null && previous.expectedBytes !== object.expectedBytes) ||
      (previous.expectedSha256 !== null && object.expectedSha256 !== null &&
        previous.expectedSha256.toLowerCase() !== object.expectedSha256.toLowerCase())
    if (metadataConflicts) throw new TypeError(`Conflicting media metadata for storage key: ${object.storageKey}`)

    if (object.expectedWidth !== null) previous.expectedWidth ??= object.expectedWidth
    if (object.expectedHeight !== null) previous.expectedHeight ??= object.expectedHeight
    if (object.expectedBytes !== null) previous.expectedBytes ??= object.expectedBytes
    if (object.expectedSha256 !== null) previous.expectedSha256 ??= object.expectedSha256
    if (object.oldUrl && !previous.oldUrls.includes(object.oldUrl)) previous.oldUrls.push(object.oldUrl)
    previous.references.push({ table: object.table, id: object.id })
  }
  return [...byKey.values()]
}

function rewriteJson(value: unknown, replacements: Map<string, string>): { value: unknown; changed: boolean } {
  if (typeof value === 'string') {
    const replacement = replacements.get(value)
    return replacement === undefined ? { value, changed: false } : { value: replacement, changed: true }
  }
  if (Array.isArray(value)) {
    let changed = false
    const next = value.map((entry) => {
      const result = rewriteJson(entry, replacements)
      changed ||= result.changed
      return result.value
    })
    return { value: next, changed }
  }
  if (value && typeof value === 'object') {
    let changed = false
    const next: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) {
      const result = rewriteJson(entry, replacements)
      next[key] = result.value
      changed ||= result.changed
    }
    return { value: next, changed }
  }
  return { value, changed: false }
}

export async function runSupabaseMediaImport(
  pool: Pool,
  uploadsRoot: string,
  storage: MediaObjectStorage | null,
  apply: boolean,
): Promise<MediaImportReport> {
  if (apply && !storage) throw new TypeError('Supabase media storage must be configured before applying uploads.')
  const [mediaResult] = await pool.query<MediaRow[]>(
    'SELECT id, storage_key, public_url, mime_type, width, height, byte_size, is_bundled FROM media ORDER BY id',
  )
  const [derivativeResult] = await pool.query<DerivativeRow[]>(
    'SELECT id, storage_key, public_url, mime_type, width, height, byte_size, sha256 FROM media_derivatives ORDER BY id',
  )
  const media = resultRows<MediaRow>(mediaResult)
  const derivatives = resultRows<DerivativeRow>(derivativeResult)
  const objects = collectObjects(media, derivatives)
  const walked = await walkUploads(uploadsRoot)
  const trackedKeys = new Set(objects.map((object) => object.storageKey))
  const report: MediaImportReport = {
    dryRun: !apply,
    trackedObjects: objects.length,
    uploadedObjects: 0,
    verifiedObjects: 0,
    missingFiles: [],
    orphanFiles: [...walked.files].filter((file) => !trackedKeys.has(file)).sort(),
    conflicts: walked.unsafe.map((storageKey) => ({ storageKey, code: 'SYMLINK_OR_SPECIAL_FILE' })),
    issues: [],
  }
  const validObjects: Array<{ object: ObjectToImport; bytes: Buffer; checksum: string }> = []
  for (const object of objects) {
    if (!walked.files.has(object.storageKey)) {
      report.missingFiles.push(object.storageKey)
      continue
    }
    try {
      const image = await readSafeImage(uploadsRoot, object.storageKey)
      const checksum = hash(image.bytes)
      if (object.expectedSha256 && checksum !== object.expectedSha256.toLowerCase()) {
        report.conflicts.push({ storageKey: object.storageKey, code: 'SHA256_MISMATCH' })
        continue
      }
      if (object.expectedBytes !== null && image.bytes.length !== object.expectedBytes) {
        report.conflicts.push({ storageKey: object.storageKey, code: 'BYTE_SIZE_MISMATCH' })
        continue
      }
      if (object.expectedWidth !== null && image.width !== object.expectedWidth) {
        report.conflicts.push({ storageKey: object.storageKey, code: 'WIDTH_MISMATCH' })
        continue
      }
      if (object.expectedHeight !== null && image.height !== object.expectedHeight) {
        report.conflicts.push({ storageKey: object.storageKey, code: 'HEIGHT_MISMATCH' })
        continue
      }
      if (object.mimeType && object.mimeType !== image.mimeType) {
        report.conflicts.push({ storageKey: object.storageKey, code: 'MIME_TYPE_MISMATCH' })
        continue
      }
      validObjects.push({ object, bytes: image.bytes, checksum })
    } catch (error) {
      const code = error instanceof TypeError && /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'IMAGE_READ_OR_VALIDATION_FAILED'
      report.conflicts.push({ storageKey: object.storageKey, code })
    }
  }
  report.missingFiles.sort()
  if (!apply || report.missingFiles.length || report.conflicts.length) return report

  const replacements = new Map<string, string>()
  for (const item of validObjects) {
    try {
      await storage!.uploadImmutable(item.object.storageKey, item.bytes, item.object.mimeType)
      const stored = await storage!.download(item.object.storageKey)
      if (!stored || hash(stored) !== item.checksum) throw new Error('STORAGE_CHECKSUM_MISMATCH')
      if (storage!.verifyPublic && !await storage!.verifyPublic(item.object.storageKey, item.checksum)) {
        throw new Error('PUBLIC_READ_VERIFICATION_FAILED')
      }
      report.uploadedObjects += 1
      report.verifiedObjects += 1
      const publicUrl = storage!.publicUrl(item.object.storageKey)
      for (const oldUrl of item.object.oldUrls) {
        if (oldUrl !== publicUrl) replacements.set(oldUrl, publicUrl)
      }
    } catch (error) {
      const code = error instanceof Error && /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'STORAGE_UPLOAD_FAILED'
      report.issues.push({ storageKey: item.object.storageKey, code })
    }
  }
  if (report.issues.length) return report

  const connection = await pool.getConnection()
  let transactionStarted = false
  try {
    await connection.beginTransaction()
    transactionStarted = true
    for (const object of objects) {
      const publicUrl = storage!.publicUrl(object.storageKey)
      for (const reference of object.references) {
        await connection.query(`UPDATE ${reference.table} SET public_url = ? WHERE id = ?`, [publicUrl, reference.id])
      }
    }

    for (const [table, idColumn, jsonColumn] of CONTENT_FIELDS) {
      const [result] = await connection.query<Array<RowDataPacket & { [key: string]: unknown }>>(
        `SELECT ${idColumn}, ${jsonColumn} FROM ${table} ORDER BY ${idColumn}`,
      )
      for (const row of resultRows<RowDataPacket>(result)) {
        const raw = row[jsonColumn]
        if (typeof raw !== 'string') continue
        let parsed: unknown
        try {
          parsed = JSON.parse(raw) as unknown
        } catch {
          if (replacements.size) throw new Error(`INVALID_${table.toUpperCase()}_JSON`)
          continue
        }
        const rewritten = rewriteJson(parsed, replacements)
        if (rewritten.changed) {
          await connection.query(
            `UPDATE ${table} SET ${jsonColumn} = ? WHERE ${idColumn} = ?`,
            [JSON.stringify(rewritten.value), row[idColumn]],
          )
        }
      }
    }
    for (const table of ['products', 'order_items'] as const) {
      const [result] = await connection.query<Array<RowDataPacket & { id: string; image_url: string | null }>>(
        `SELECT id, image_url FROM ${table} WHERE image_url IS NOT NULL ORDER BY id`,
      )
      for (const row of resultRows<RowDataPacket & { id: string; image_url: string | null }>(result)) {
        const updated = row.image_url ? replacements.get(row.image_url) : undefined
        if (updated) await connection.query(`UPDATE ${table} SET image_url = ? WHERE id = ?`, [updated, row.id])
      }
    }
    await connection.commit()
    transactionStarted = false
  } catch (error) {
    if (transactionStarted) await connection.rollback().catch(() => undefined)
    report.issues.push({ storageKey: '', code: error instanceof Error && /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'DATABASE_REFERENCE_UPDATE_FAILED' })
  } finally {
    connection.release()
  }
  return report
}
