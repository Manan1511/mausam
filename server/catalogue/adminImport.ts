import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { DatabaseConfig } from '../config.js'
import { reviewedImageManifest, type ReviewedProductImage } from './imageManifest.js'

export const MAX_CATALOGUE_SOURCE_IMAGE_BYTES = 12 * 1024 * 1024

export interface CatalogueImportState {
  version: 1
  adminId: string
  databaseName: string
  targetFingerprint: string
  dryRunSourceKeys: string[]
  appliedSourceKeys: string[]
  sourceCleaned: boolean
}

function validateUploadsDirectory(uploadsDir: string): string {
  if (!path.isAbsolute(uploadsDir)) throw new TypeError('The persistent upload directory must be absolute.')
  return path.resolve(uploadsDir)
}

export function catalogueImportControlDirectory(uploadsDir: string): string {
  return path.join(validateUploadsDirectory(uploadsDir), '.catalogue-import')
}

export function catalogueImportSourceDirectory(uploadsDir: string): string {
  return path.join(catalogueImportControlDirectory(uploadsDir), 'source')
}

export function targetFingerprint(database: Pick<DatabaseConfig, 'host' | 'port' | 'name'>): string {
  const identity = JSON.stringify([database.host.trim().toLowerCase(), database.port, database.name])
  return createHash('sha256').update(identity).digest('hex')
}

export function verifyCatalogueSourceUpload(
  relativePath: string,
  contents: Buffer,
  images: readonly ReviewedProductImage[] = reviewedImageManifest,
): ReviewedProductImage {
  if (!relativePath || relativePath.includes('\\') || relativePath.includes('\0') || relativePath.startsWith('/') ||
    relativePath.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new TypeError('The source image path is unsafe.')
  }
  if (!Buffer.isBuffer(contents) || contents.length === 0 || contents.length > MAX_CATALOGUE_SOURCE_IMAGE_BYTES) {
    throw new TypeError('The source image must be a non-empty file no larger than 12 MB.')
  }
  const definition = images.find((image) => image.relativePath === relativePath && image.disposition === 'include')
  if (!definition) throw new TypeError('This image is not included in the reviewed product catalogue.')
  const actualHash = createHash('sha256').update(contents).digest('hex')
  if (actualHash !== definition.sha256) throw new TypeError('This image does not match its reviewed SHA-256 hash.')
  return definition
}

export function createCatalogueImportState(
  adminId: string,
  databaseName: string,
  fingerprint: string,
): CatalogueImportState {
  if (!adminId || !databaseName || !/^[a-f\d]{64}$/i.test(fingerprint)) {
    throw new TypeError('The catalogue import owner or database target is invalid.')
  }
  return {
    version: 1,
    adminId,
    databaseName,
    targetFingerprint: fingerprint,
    dryRunSourceKeys: [],
    appliedSourceKeys: [],
    sourceCleaned: false,
  }
}

function isState(value: unknown): value is CatalogueImportState {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const state = value as Record<string, unknown>
  const validKeys = (keys: unknown) => Array.isArray(keys) && keys.length <= 100 &&
    keys.every((key) => typeof key === 'string' && key.length > 0 && key.length <= 191) && new Set(keys).size === keys.length
  return state.version === 1 && typeof state.adminId === 'string' && state.adminId.length > 0 &&
    typeof state.databaseName === 'string' && state.databaseName.length > 0 &&
    typeof state.targetFingerprint === 'string' && /^[a-f\d]{64}$/i.test(state.targetFingerprint) &&
    validKeys(state.dryRunSourceKeys) && validKeys(state.appliedSourceKeys) && typeof state.sourceCleaned === 'boolean'
}

function stateFilePath(uploadsDir: string): string {
  return path.join(catalogueImportControlDirectory(uploadsDir), 'state.json')
}

async function readStateFile(uploadsDir: string): Promise<CatalogueImportState | null> {
  try {
    const contents = await readFile(stateFilePath(uploadsDir), 'utf8')
    const parsed: unknown = JSON.parse(contents)
    if (!isState(parsed)) throw new TypeError('Catalogue import state is invalid. Clear the temporary import files and restart.')
    return parsed
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

export async function readCatalogueImportState(
  uploadsDir: string,
  adminId: string,
  databaseName: string,
  fingerprint: string,
): Promise<CatalogueImportState | null> {
  const state = await readStateFile(uploadsDir)
  if (!state) return null
  if (state.adminId !== adminId) throw new TypeError('This staged catalogue import belongs to another administrator.')
  if (state.databaseName !== databaseName || state.targetFingerprint !== fingerprint) {
    throw new TypeError('This staged catalogue import belongs to a different database target.')
  }
  return state
}

const stateQueues = new Map<string, Promise<void>>()

async function withStateQueue<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const previous = stateQueues.get(key) ?? Promise.resolve()
  let release = () => {}
  const current = new Promise<void>((resolve) => { release = resolve })
  const queued = previous.then(() => current)
  stateQueues.set(key, queued)
  await previous
  try {
    return await operation()
  } finally {
    release()
    if (stateQueues.get(key) === queued) stateQueues.delete(key)
  }
}

export async function updateCatalogueImportState(
  uploadsDir: string,
  update: (current: CatalogueImportState | null) => CatalogueImportState,
): Promise<CatalogueImportState> {
  const target = stateFilePath(uploadsDir)
  return withStateQueue(target, async () => {
    const current = await readStateFile(uploadsDir)
    const next = update(current)
    if (!isState(next)) throw new TypeError('The updated catalogue import state is invalid.')
    if (current && (next.adminId !== current.adminId || next.databaseName !== current.databaseName ||
      next.targetFingerprint !== current.targetFingerprint)) {
      throw new TypeError('The staged catalogue import owner and database target cannot be changed.')
    }
    const directory = path.dirname(target)
    await mkdir(directory, { recursive: true })
    const temporary = `${target}.${randomUUID()}.tmp`
    await writeFile(temporary, JSON.stringify(next), { flag: 'wx', mode: 0o600 })
    try {
      await rename(temporary, target)
    } catch (error) {
      await import('node:fs/promises').then(({ unlink }) => unlink(temporary).catch(() => undefined))
      throw error
    }
    return next
  })
}
