export interface DirectoryFileHandleLike {
  readonly kind: 'file'
  getFile(): Promise<File>
}

export interface DirectoryHandleLike {
  readonly kind: 'directory'
  entries(): AsyncIterable<[string, DirectoryEntry]>
}

export type DirectoryEntry = DirectoryFileHandleLike | DirectoryHandleLike

export interface CatalogueDirectoryFile {
  relativePath: string
  file: File
}

type DirectoryUploadFile = File & { webkitRelativePath?: string }

export async function collectCatalogueDirectoryFiles(
  root: DirectoryHandleLike,
  expectedPaths: readonly string[],
): Promise<CatalogueDirectoryFile[]> {
  const expected = new Set(expectedPaths)
  const found = new Map<string, File>()

  async function collect(directory: DirectoryHandleLike, prefix: string): Promise<void> {
    for await (const [name, entry] of directory.entries()) {
      const relativePath = prefix ? `${prefix}/${name}` : name
      if (entry.kind === 'directory') {
        if (expectedPaths.some((path) => path.startsWith(`${relativePath}/`))) {
          await collect(entry, relativePath)
        }
      } else if (expected.has(relativePath)) {
        found.set(relativePath, await entry.getFile())
      }
    }
  }

  await collect(root, '')
  return expectedPaths.flatMap((relativePath) => {
    const file = found.get(relativePath)
    return file ? [{ relativePath, file }] : []
  })
}

export function normalizeDirectoryInputFiles(
  files: readonly File[],
  expectedPaths: readonly string[],
): CatalogueDirectoryFile[] {
  const expected = new Set(expectedPaths)
  const found = new Map<string, File | null>()

  for (const file of files) {
    const browserPath = (file as DirectoryUploadFile).webkitRelativePath?.replaceAll('\\', '/') ?? ''
    if (!browserPath) continue

    let relativePath = browserPath
    if (!expected.has(relativePath)) {
      const rootSeparator = browserPath.indexOf('/')
      if (rootSeparator <= 0) continue
      relativePath = browserPath.slice(rootSeparator + 1)
    }
    if (!expected.has(relativePath)) continue

    found.set(relativePath, found.has(relativePath) ? null : file)
  }

  return expectedPaths.flatMap((relativePath) => {
    const file = found.get(relativePath)
    return file ? [{ relativePath, file }] : []
  })
}
