import { createHash } from 'node:crypto'

/** Hashes inert JSON-LD scripts so the CSP can block executable inline scripts. */
export function extractInlineJsonLdHashes(html: string): string[] {
  const hashes = new Set<string>()
  const scripts = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi

  for (const match of html.matchAll(scripts)) {
    const attributes = match[1] ?? ''
    const typeMatch = attributes.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
    const type = (typeMatch?.[1] ?? typeMatch?.[2] ?? typeMatch?.[3] ?? '').trim().toLowerCase()
    if (type !== 'application/ld+json') continue

    // HTML input preprocessing normalizes CRLF and lone CR to LF before CSP hashes are checked.
    const body = (match[2] ?? '').replace(/\r\n?/g, '\n')
    hashes.add(`sha256-${createHash('sha256').update(body).digest('base64')}`)
  }

  return [...hashes]
}
