import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { Pool } from '../server/db/pool.ts'
import { loadConfig } from '../server/config.ts'
import { createApp } from '../server/app.ts'
import { createCsrfToken } from '../server/domain/security.ts'
import { targetFingerprint } from '../server/catalogue/adminImport.ts'
import { extractInlineJsonLdHashes } from '../server/securityHeaders.ts'

test('sitemap contains published product URLs and product pages use their own canonical', async () => {
  const clientDirectory = await mkdtemp(path.join(os.tmpdir(), 'mausam-seo-'))
  await writeFile(path.join(clientDirectory, 'index.html'), '<html><head><meta name="robots" content="index, follow, max-image-preview:large" /><link rel="canonical" href="https://mausamart.com/" /></head></html>')
  const pool = { async query() { return [[{ handle: 'rose-candle' }], undefined] } } as never
  const app = createApp({ config: loadConfig({ APP_MODE: 'preview', PUBLIC_ORIGIN: 'https://mausamart.com' }), pool, clientDirectory })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  try {
    const base = `http://127.0.0.1:${address.port}`
    const sitemap = await (await fetch(`${base}/sitemap.xml`)).text()
    assert.match(sitemap, /https:\/\/mausamart\.com\/products\/rose-candle/)
    const product = await (await fetch(`${base}/products/rose-candle`)).text()
    assert.match(product, /rel="canonical" href="https:\/\/mausamart\.com\/products\/rose-candle"/)
    const admin = await (await fetch(`${base}/admin`)).text()
    assert.match(admin, /noindex, nofollow/)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    await rm(clientDirectory, { recursive: true, force: true })
  }
})

test('product structured data reflects live price and availability and is allowed by CSP', async () => {
  const clientDirectory = await mkdtemp(path.join(os.tmpdir(), 'mausam-product-seo-'))
  await writeFile(path.join(clientDirectory, 'index.html'), '<html><head><link rel="canonical" href="https://mausamart.com/" /></head></html>')
  const row = { id: 'p1', handle: 'rose', title: 'Rose', category: 'candles', subtitle: '', badge: null, description: 'A candle', vendor: 'Mausam', status: 'published', media_id: null, image_url: null, image_alt: null, specs_json: '{}', featured: 0, variant_id: 'v1', variant_title: 'Standard', sku: null, price_paise: 12000, compare_at_paise: null, stock_quantity: 4, options_json: '{}', is_active: 1, reserved_quantity: 0 }
  const pool = { async execute(sql: string) {
    if (sql.includes('SELECT p.id FROM products')) return [[{ id: 'p1' }], undefined]
    if (sql.includes('FROM product_images')) return [[], undefined]
    return [[row], undefined]
  } } as never
  const app = createApp({ config: loadConfig({ APP_MODE: 'preview', PUBLIC_ORIGIN: 'https://mausamart.com' }), pool, clientDirectory })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/products/rose`)
    const html = await response.text()
    const body = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)?.[1]
    assert.ok(body)
    const data = JSON.parse(body)
    assert.equal(data.offers[0].price, '120.00')
    assert.equal(data.offers[0].availability, 'https://schema.org/InStock')
    assert.ok(response.headers.get('content-security-policy')?.includes(`'sha256-${createHash('sha256').update(body).digest('base64')}'`))
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    await rm(clientDirectory, { recursive: true, force: true })
  }
})

test('preview server exposes a non-secret health endpoint without requiring MySQL', async () => {
  const app = createApp({ config: loadConfig({ APP_MODE: 'preview' }), pool: null })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/health`)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      status: 'ok',
      mode: 'preview',
      database: 'unconfigured',
    })
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})

test('legacy uploaded image URLs redirect only to the configured public Supabase bucket', async () => {
  const supabaseUrl = 'https://mausam-test.supabase.co'
  const app = createApp({
    config: loadConfig({
      APP_MODE: 'preview',
      DATABASE_URL: 'postgresql://postgres.test:secret@localhost:5432/mausam_test',
      SESSION_SECRET: 's'.repeat(48),
      SUPABASE_URL: supabaseUrl,
      SUPABASE_SECRET_KEY: 'sb_secret_test',
      SUPABASE_STORAGE_BUCKET: 'mausam-media',
    }),
    pool: {
      async query(sql: string) {
        if (sql.includes('FROM media WHERE storage_key')) {
          return [[{ public_url: `${supabaseUrl}/storage/v1/object/public/mausam-media/uploads/legacy.webp` }], undefined]
        }
        return [[], undefined]
      },
    } as never,
  })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/uploads/uploads/legacy.webp`, { redirect: 'manual' })
    assert.equal(response.status, 302)
    assert.equal(response.headers.get('location'), `${supabaseUrl}/storage/v1/object/public/mausam-media/uploads/legacy.webp`)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})

test('Express trusts only the configured proxy hop count', () => {
  const app = createApp({ config: loadConfig({ APP_MODE: 'preview', TRUST_PROXY_HOPS: '1' }), pool: null })
  assert.equal(app.get('trust proxy'), 1)
})

test('auth mutations reject missing and cross-origin browser requests', async () => {
  const app = createApp({ config: loadConfig({ APP_MODE: 'preview' }), pool: null })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')

  try {
    const missingOrigin = await fetch(`http://127.0.0.1:${address.port}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}),
    })
    assert.equal(missingOrigin.status, 403)

    const foreignOrigin = await fetch(`http://127.0.0.1:${address.port}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://attacker.example' },
      body: JSON.stringify({}),
    })
    assert.equal(foreignOrigin.status, 403)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})

test('auth APIs report missing backend configuration instead of switching to a fallback', async () => {
  const app = createApp({ config: loadConfig({ APP_MODE: 'preview' }), pool: null })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ email: 'buyer@example.com', password: 'AtelierPassphrase1!' }),
    })
    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), { error: 'Account services are not configured.' })
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})

test('internal job catch-up requires its bearer secret and validates bounded batches', async () => {
  const secret = 'a-job-runner-secret-that-is-long-enough'
  let calledWith = 0
  const app = createApp({
    config: loadConfig({ APP_MODE: 'preview', JOB_RUNNER_SECRET: secret }),
    pool: {} as Pool,
    runJobs: async (maxItems = 0) => {
      calledWith = maxItems
      return { processed: 1, retried: 0, failed: 0 }
    },
  })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')

  try {
    const endpoint = `http://127.0.0.1:${address.port}/api/internal/jobs/run`
    const unauthorized = await fetch(endpoint, { method: 'POST' })
    assert.equal(unauthorized.status, 401)

    const invalidBatch = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ maxItems: 51 }),
    })
    assert.equal(invalidBatch.status, 400)

    const allowed = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ maxItems: 2 }),
    })
    assert.equal(allowed.status, 202)
    assert.equal(calledWith, 2)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})

test('a blocked client cannot create another anonymous CSRF session', async () => {
  let sessionCreated = false
  const blockedUntil = new Date(Date.now() + 60_000)
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql: string) {
      if (sql.includes('FROM auth_rate_limits')) {
        return [[{ window_started_at: new Date(), attempts: 20, blocked_until: blockedUntil }], []]
      }
      return [[], []]
    },
  }
  const pool = {
    async getConnection() { return connection },
    async execute(sql: string) {
      if (sql.includes('INSERT INTO sessions')) sessionCreated = true
      return [{ affectedRows: 1 }, []]
    },
  } as never
  const app = createApp({
    config: loadConfig({ APP_MODE: 'preview', SESSION_SECRET: 's'.repeat(48) }),
    pool,
  })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/auth/csrf`)
    assert.equal(response.status, 429)
    assert.equal(sessionCreated, false)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})

test('the job runner can requeue and audit a failed background item', async () => {
  const secret = 'a-job-runner-secret-that-is-long-enough'
  const itemId = '3d594650-83e4-4cbb-b5f7-2f818a4e3c12'
  let itemStatus = 'failed'
  let audit: { sql: string; values: unknown[] } | null = null
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql: string, values: unknown[] = []) {
      if (sql.includes('SELECT status, attempts, last_error FROM background_jobs')) {
        return [[{ status: itemStatus, attempts: 12, last_error: 'provider_timeout' }], []]
      }
      if (sql.includes("UPDATE background_jobs SET status = 'queued'")) itemStatus = 'queued'
      if (sql.includes('INSERT INTO audit_log')) audit = { sql, values }
      return [{ affectedRows: 1 }, []]
    },
  }
  const pool = { async getConnection() { return connection } } as never
  const app = createApp({
    config: loadConfig({ APP_MODE: 'preview', JOB_RUNNER_SECRET: secret }),
    pool,
  })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/internal/jobs/retry-failed`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ queue: 'jobs', id: itemId }),
    })
    assert.equal(response.status, 202)
    assert.deepEqual(await response.json(), { status: 'queued' })
    assert.equal(itemStatus, 'queued')
    assert.ok(audit)
    assert.match(audit.sql, /failed_queue_item_requeued/)
    assert.match(String(audit.values[3]), /"previousAttempts":12/)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})

test('logging out an already anonymous session does not mint another session', async () => {
  const secret = 's'.repeat(48)
  const token = 'a'.repeat(43)
  let sessionInserts = 0
  const pool = {
    async execute(sql: string) {
      if (sql.includes('FROM sessions s LEFT JOIN users u')) {
        return [[{
          session_id: 'session-1', user_id: null, expires_at: new Date(Date.now() + 60_000),
          email: null, role: null, email_verified_at: null, disabled_at: null,
        }], []]
      }
      if (sql.includes('INSERT INTO sessions')) sessionInserts += 1
      return [{ affectedRows: 1 }, []]
    },
  } as never
  const app = createApp({ config: loadConfig({ APP_MODE: 'preview', SESSION_SECRET: secret }), pool })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Origin: 'http://localhost:5173',
        Cookie: `mausam.sid=${token}`,
        'Content-Type': 'application/json',
        'x-csrf-token': createCsrfToken(token, secret),
      },
      body: JSON.stringify({}),
    })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { authenticated: false })
    assert.equal(sessionInserts, 0)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})

test('catalogue admin import is authenticated, CSRF protected, and cannot apply without a dry run', async () => {
  const secret = 's'.repeat(48)
  const sessionToken = 'catalogue-admin-session-token-1234567890'
  const database = { host: '127.0.0.1', port: 5432, name: 'u123_products' }
  const uploadRoot = await mkdtemp(path.join(os.tmpdir(), 'mausam-admin-import-route-'))
  const pool = {
    async execute(sql: string) {
      if (sql.includes('FROM sessions s LEFT JOIN users u')) {
        return [[{
          session_id: 'admin-session', user_id: 'admin-user', expires_at: new Date(Date.now() + 60_000),
          email: 'owner@example.com', role: 'admin', email_verified_at: new Date(), disabled_at: null,
        }], []]
      }
      if (sql.includes('SELECT current_database()')) return [[{ database_name: database.name }], []]
      return [[], []]
    },
  } as never
  const app = createApp({
    config: loadConfig({
      APP_MODE: 'preview', PUBLIC_ORIGIN: 'https://mausamart.com', SESSION_SECRET: secret,
      DATABASE_URL: `postgresql://catalogue_test:not-a-real-password@${database.host}:${database.port}/${database.name}`,
      UPLOADS_DIR: uploadRoot,
    }),
    pool,
  })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const endpoint = `http://127.0.0.1:${address.port}/api/admin/catalogue-import`
  const cookie = `__Host-mausam.sid=${sessionToken}`
  const csrf = createCsrfToken(sessionToken, secret)
  const mutationHeaders = { Origin: 'https://mausamart.com', Cookie: cookie, 'x-csrf-token': csrf }

  try {
    const anonymous = await fetch(endpoint)
    assert.equal(anonymous.status, 401)

    const missingOrigin = await fetch(`${endpoint}/start`, {
      method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(missingOrigin.status, 403)

    const missingCsrf = await fetch(`${endpoint}/start`, {
      method: 'POST', headers: { Origin: 'https://mausamart.com', Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(missingCsrf.status, 403)

    const started = await fetch(`${endpoint}/start`, {
      method: 'POST', headers: { ...mutationHeaders, 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(started.status, 200)
    const startedBody = await started.json() as { started: boolean; databaseName: string; targetFingerprint: string }
    assert.equal(startedBody.started, true)
    assert.equal(startedBody.databaseName, database.name)
    assert.equal(startedBody.targetFingerprint, targetFingerprint(database))

    const notReviewed = await fetch(`${endpoint}/source?path=not-reviewed.jpeg`, {
      method: 'PUT',
      headers: { ...mutationHeaders, 'Content-Type': 'application/octet-stream' },
      body: new Uint8Array([1, 2, 3]),
    })
    assert.equal(notReviewed.status, 400)

    const applyWithoutDryRun = await fetch(`${endpoint}/apply`, {
      method: 'POST', headers: { ...mutationHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceKey: 'bell-jar-candle', databaseName: database.name, targetFingerprint: targetFingerprint(database) }),
    })
    assert.equal(applyWithoutDryRun.status, 409)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    await rm(uploadRoot, { recursive: true, force: true })
  }
})

test('live admin reports catalogue import as setup-only without uploads storage and blocks mutations', async () => {
  const secret = 's'.repeat(48)
  const sessionToken = 'catalogue-admin-session-token-123456'
  const database = { host: '127.0.0.1', port: 5432, name: 'mausam_live' }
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
  } as never
  const config = loadConfig({
    APP_MODE: 'live',
    PUBLIC_ORIGIN: 'https://mausamart.com',
    SESSION_SECRET: secret,
    JOB_RUNNER_SECRET: 'j'.repeat(48),
    DATABASE_URL: `postgresql://live_test:not-a-real-password@${database.host}:${database.port}/${database.name}`,
    SUPABASE_URL: 'https://project-ref.supabase.co',
    SUPABASE_SECRET_KEY: 'not-a-real-storage-key',
    RAZORPAY_KEY_ID: 'rzp_live_test',
    RAZORPAY_KEY_SECRET: 'not-a-real-payment-key',
    RAZORPAY_WEBHOOK_SECRET: 'not-a-real-webhook-secret',
  })
  assert.equal(config.uploadsDir, null)
  const app = createApp({ config, pool })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const endpoint = `http://127.0.0.1:${address.port}/api/admin/catalogue-import`
  const cookie = `__Host-mausam.sid=${sessionToken}`
  const csrf = createCsrfToken(sessionToken, secret)

  try {
    const status = await fetch(endpoint, { headers: { Cookie: cookie } })
    assert.equal(status.status, 200)
    assert.deepEqual(await status.json(), {
      disabled: true,
      mode: 'live',
      reason: 'The initial catalogue importer is for setup and is disabled on the live store. Manage products below.',
    })

    const start = await fetch(`${endpoint}/start`, {
      method: 'POST',
      headers: {
        Origin: 'https://mausamart.com',
        Cookie: cookie,
        'x-csrf-token': csrf,
        'Content-Type': 'application/json',
      },
      body: '{}',
    })
    assert.equal(start.status, 409)
    assert.match(String((await start.json() as { error: string }).error), /disabled in live mode/i)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})

test('API mutation middleware rejects cross-origin and missing-CSRF writes globally', async () => {
  const secret = 's'.repeat(48)
  const sessionToken = 'anonymous-session-token-with-enough-length-123456'
  const app = createApp({
    config: loadConfig({ APP_MODE: 'preview', PUBLIC_ORIGIN: 'https://mausamart.com', SESSION_SECRET: secret }),
    pool: null,
  })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const endpoint = `http://127.0.0.1:${address.port}/api/future-mutation`

  try {
    const crossOrigin = await fetch(endpoint, {
      method: 'POST', headers: { Origin: 'https://attacker.example', 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(crossOrigin.status, 403)

    const noCsrf = await fetch(endpoint, {
      method: 'POST', headers: { Origin: 'https://mausamart.com', 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(noCsrf.status, 403)

    const authorizedSecurityHeaders = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Origin: 'https://mausamart.com',
        Cookie: `__Host-mausam.sid=${sessionToken}`,
        'x-csrf-token': createCsrfToken(sessionToken, secret),
        'Content-Type': 'application/json',
      },
      body: '{}',
    })
    assert.equal(authorizedSecurityHeaders.status, 404)

    const oversizedJson = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Origin: 'https://mausamart.com',
        Cookie: `__Host-mausam.sid=${sessionToken}`,
        'x-csrf-token': createCsrfToken(sessionToken, secret),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ value: 'x'.repeat(256 * 1024) }),
    })
    assert.equal(oversizedJson.status, 413)
    assert.deepEqual(await oversizedJson.json(), { error: 'The request body is too large.' })

    const bearerRoute = await fetch(`http://127.0.0.1:${address.port}/api/internal/jobs/run`, { method: 'POST' })
    assert.equal(bearerRoute.status, 401)

    const webhookRoute = await fetch(`http://127.0.0.1:${address.port}/api/webhooks/razorpay`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    })
    assert.equal(webhookRoute.status, 503)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})

test('security headers allow only the site JSON-LD script hash and required storefront integrations', async () => {
  const clientDirectory = await mkdtemp(path.join(os.tmpdir(), 'mausam-security-headers-'))
  const scriptBody = '\n  {"@context":"https://schema.org","name":"Mausam"}\n'
  await writeFile(path.join(clientDirectory, 'index.html'),
    `<html><head><script type="application/ld+json">${scriptBody}</script></head><body></body></html>`)
  const expectedHash = extractInlineJsonLdHashes(`<script type="application/ld+json">${scriptBody}</script>`)[0]
  assert.ok(expectedHash)
  const app = createApp({ config: loadConfig({ APP_MODE: 'preview' }), pool: null, clientDirectory })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/`)
    const policy = response.headers.get('content-security-policy') ?? ''
    assert.match(policy, /default-src 'self'/)
    assert.match(policy, /script-src[^;]*'self'[^;]*https:\/\/checkout\.razorpay\.com/)
    assert.ok(policy.includes(`'${expectedHash}'`))
    assert.doesNotMatch(policy, /script-src[^;]*unsafe-inline/)
    assert.match(policy, /style-src[^;]*https:\/\/fonts\.googleapis\.com/)
    assert.match(policy, /frame-src[^;]*razorpay\.com/)
    assert.match(policy, /object-src 'none'/)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    await rm(clientDirectory, { recursive: true, force: true })
  }
})
