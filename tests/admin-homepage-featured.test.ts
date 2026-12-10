import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'
import type { Pool } from '../server/db/pool.ts'
import { createApp } from '../server/app.ts'
import { loadConfig } from '../server/config.ts'
import { createCsrfToken } from '../server/domain/security.ts'
import { DEFAULT_HOMEPAGE_CONTENT } from '../src/admin/adminTypes.ts'

test('admin homepage can retain a draft product in the featured row until it is published', async () => {
  const secret = 's'.repeat(48)
  const sessionToken = 'draft-featured-admin-session-token-123456'
  const draftProductId = 'b2b2b2b2-2222-4222-8222-222222222222'
  let featuredProductQuery = ''
  let savedContent: { featuredProductIds?: string[] } | null = null
  let featuredFlagWritten = false

  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql: string, values: unknown[] = []) {
      if (sql.includes('SELECT id FROM products WHERE')) {
        featuredProductQuery = sql
        return [sql.includes("status = 'published'") ? [] : [{ id: draftProductId }], []]
      }
      if (sql.includes('INSERT INTO content_records')) {
        savedContent = JSON.parse(String(values[0])) as { featuredProductIds?: string[] }
      }
      if (sql.includes('UPDATE products SET featured = 1')) featuredFlagWritten = true
      return [{ affectedRows: 1 }, []]
    },
  }
  const pool = {
    async execute(sql: string) {
      if (sql.includes('FROM sessions s LEFT JOIN users u')) {
        return [[{
          session_id: 'admin-session', user_id: 'admin-user', expires_at: new Date(Date.now() + 60_000),
          email: 'owner@example.com', role: 'admin', email_verified_at: new Date(), disabled_at: null,
        }], []]
      }
      return [[], []]
    },
    async getConnection() { return connection },
  } as unknown as Pool
  const app = createApp({
    config: loadConfig({
      APP_MODE: 'preview', PUBLIC_ORIGIN: 'https://shop.example', SESSION_SECRET: secret,
    }),
    pool,
  })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const content = structuredClone(DEFAULT_HOMEPAGE_CONTENT)
  content.featuredProductIds = [draftProductId]

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/admin/content`, {
      method: 'POST',
      headers: {
        Origin: 'https://shop.example',
        Cookie: `__Host-mausam.sid=${sessionToken}`,
        'Content-Type': 'application/json',
        'x-csrf-token': createCsrfToken(sessionToken, secret),
      },
      body: JSON.stringify(content),
    })

    assert.equal(response.status, 200, JSON.stringify(await response.json()))
    assert.deepEqual(savedContent?.featuredProductIds, [draftProductId])
    assert.deepEqual(featuredProductQuery.includes("status = 'published'"), false)
    assert.equal(featuredFlagWritten, true)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})
