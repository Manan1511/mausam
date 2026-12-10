import { randomUUID } from 'node:crypto'
import { link, lstat, mkdir, open, readFile, realpath, unlink } from 'node:fs/promises'
import path from 'node:path'

export const PRODUCT_IMAGE_PIPELINE_VERSION = 'product-webp-v1'

export class ImmutableUploadConflictError extends Error {
  constructor(key: string) {
    super(`An immutable upload already exists with different content: ${key}`)
    this.name = 'ImmutableUploadConflictError'
  }
}

function pathIsWithin(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate)
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
}

function resolveUploadPath(root: string, key: string): string {
  if (!path.isAbsolute(root)) throw new TypeError('Upload root must be an absolute path.')
  if (!key || key.includes('\\') || key.includes('\0') || key.startsWith('/')) {
    throw new TypeError('Upload key must be a safe relative POSIX path.')
  }
  const segments = key.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..' || /^[a-z]:$/i.test(segment))) {
    throw new TypeError('Upload key must not contain traversal or empty path segments.')
  }

  const absoluteRoot = path.resolve(root)
  const destination = path.resolve(absoluteRoot, ...segments)
  if (!pathIsWithin(absoluteRoot, destination) || destination === absoluteRoot) {
    throw new TypeError('Upload key escapes the configured upload root.')
  }
  return destination
}

export function productImageDerivativeKey(mediaId: string, sha256: string): string {
  if (!/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(mediaId)) {
    throw new TypeError('Product image media ID is invalid.')
  }
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw new TypeError('Product image derivative hash is invalid.')
  return `catalogue/${PRODUCT_IMAGE_PIPELINE_VERSION}/${mediaId}/${sha256}.webp`
}

export async function writeImmutableUpload(root: string, key: string, buffer: Buffer): Promise<void> {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new TypeError('Upload contents must be a non-empty Buffer.')
  const destination = resolveUploadPath(root, key)
  const absoluteRoot = path.resolve(root)
  await mkdir(absoluteRoot, { recursive: true })
  const realRoot = await realpath(absoluteRoot)
  const parent = path.dirname(destination)
  await mkdir(parent, { recursive: true })
  const realParent = await realpath(parent)
  if (!pathIsWithin(realRoot, realParent)) throw new TypeError('Upload path resolves outside the configured upload root.')

  const temporary = path.join(parent, `.${path.basename(destination)}.${randomUUID()}.tmp`)
  const file = await open(temporary, 'wx', 0o600)
  try {
    await file.writeFile(buffer)
    await file.sync()
  } finally {
    await file.close()
  }

  try {
    await link(temporary, destination)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'EEXIST') throw error
    const existingInfo = await lstat(destination)
    if (!existingInfo.isFile() || existingInfo.isSymbolicLink()) throw new ImmutableUploadConflictError(key)
    const existing = await readFile(destination)
    if (!existing.equals(buffer)) throw new ImmutableUploadConflictError(key)
  } finally {
    await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error
    })
  }
}

export async function deleteStoredUpload(root: string, key: string): Promise<boolean> {
  const destination = resolveUploadPath(root, key)
  const absoluteRoot = path.resolve(root)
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
  if (!pathIsWithin(realRoot, realParent)) throw new TypeError('Upload path resolves outside the configured upload root.')
  let metadata
  try {
    metadata = await lstat(destination)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
  if (!metadata.isFile() || metadata.isSymbolicLink()) throw new TypeError('Only regular files can be removed from upload storage.')
  await unlink(destination)
  return true
}
