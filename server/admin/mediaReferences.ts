export interface MediaContentRecord {
  payload_json: string
}

export interface ContentMediaReference {
  id: string
  url: string
}

export function hasMediaReferences({
  mediaId,
  publicUrls,
  productReferences,
  galleryReferences,
  orderItemReferences,
  contentRecords,
}: {
  mediaId: string
  publicUrls: readonly string[]
  productReferences: boolean
  galleryReferences: boolean
  orderItemReferences: boolean
  contentRecords: readonly MediaContentRecord[]
}): boolean {
  return productReferences || galleryReferences || orderItemReferences ||
    contentReferencesMedia(contentRecords, mediaId, publicUrls)
}

export function extractContentMediaReferences(value: unknown): ContentMediaReference[] {
  const found = new Map<string, ContentMediaReference>()
  const visit = (current: unknown): void => {
    if (Array.isArray(current)) {
      current.forEach(visit)
      return
    }
    if (typeof current !== 'object' || current === null) return
    const record = current as Record<string, unknown>
    if (typeof record.id === 'string' && typeof record.url === 'string') {
      found.set(`${record.id}\0${record.url}`, { id: record.id, url: record.url })
    }
    Object.values(record).forEach(visit)
  }
  visit(value)
  return [...found.values()]
}

export function contentReferencesMedia(
  records: readonly MediaContentRecord[],
  mediaId: string,
  publicUrls: readonly string[],
): boolean {
  const references = new Set([mediaId, ...publicUrls])
  return records.some((record) => {
    try {
      const root: unknown = JSON.parse(record.payload_json)
      const visit = (value: unknown): boolean => {
        if (typeof value === 'string') return references.has(value)
        if (Array.isArray(value)) return value.some(visit)
        if (typeof value !== 'object' || value === null) return false
        return Object.values(value).some(visit)
      }
      return visit(root)
    } catch {
      // An unreadable page record may contain the reference, so deletion must fail closed.
      return true
    }
  })
}
