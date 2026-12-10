import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { parse } from 'dotenv'
import test from 'node:test'
import { loadConfig, parseAppMode, parseListenPort } from '../server/config.ts'

test('checked-in environment example starts safely in preview mode', async () => {
  const environment = parse(await readFile(new URL('../.env.example', import.meta.url), 'utf8'))
  const config = loadConfig(environment)
  assert.equal(config.mode, 'preview')
  assert.equal(config.database, null)
  assert.equal(config.supabaseStorage, null)
})

test('application modes are explicit and never silently fall back after invalid input', () => {
  assert.equal(parseAppMode(undefined), 'preview')
  assert.equal(parseAppMode('preview'), 'preview')
  assert.equal(parseAppMode('test'), 'test')
  assert.equal(parseAppMode('live'), 'live')
  assert.throws(() => parseAppMode('production'), { name: 'TypeError' })
})

test('the managed Node server defaults to port 3000 and rejects invalid ports', () => {
  assert.equal(parseListenPort(undefined), 3000)
  assert.equal(parseListenPort('8123'), 8123)
  for (const value of ['0', '65536', '3000.5', 'PORT']) {
    assert.throws(() => parseListenPort(value), { name: 'RangeError' })
  }
})

test('trusted proxy hop count is explicit and bounded for client IP rate limiting', () => {
  assert.equal(loadConfig({ APP_MODE: 'preview' }).trustProxyHops, 0)
  assert.equal(loadConfig({ APP_MODE: 'preview', TRUST_PROXY_HOPS: '1' }).trustProxyHops, 1)
  for (const value of ['-1', '1.5', '11', 'unknown']) {
    assert.throws(() => loadConfig({ APP_MODE: 'preview', TRUST_PROXY_HOPS: value }), { name: 'RangeError' })
  }
})

test('database configuration accepts PostgreSQL URLs and decodes pooler credentials', () => {
  const config = loadConfig({
    APP_MODE: 'preview',
    DATABASE_URL: 'postgresql://postgres.project-ref:p%40ss%2Bword@aws-0-ap-south-1.pooler.supabase.com:5432/postgres',
    DB_SSL: 'true',
    SESSION_SECRET: 's'.repeat(48),
  })

  assert.equal(config.database?.host, 'aws-0-ap-south-1.pooler.supabase.com')
  assert.equal(config.database?.port, 5432)
  assert.equal(config.database?.user, 'postgres.project-ref')
  assert.equal(config.database?.password, 'p@ss+word')
  assert.equal(config.database?.name, 'postgres')
  assert.equal(config.database?.ssl, true)
})

test('database configuration rejects legacy MySQL connection URLs', () => {
  assert.throws(
    () => loadConfig({ APP_MODE: 'preview', DATABASE_URL: 'mysql://user:pass@db.example/shop' }),
    /postgres(?:ql)?:\/\//i,
  )
})

test('Supabase Storage configuration is server-only, complete, and uses a safe bucket name', () => {
  const configured = loadConfig({
    APP_MODE: 'preview',
    SUPABASE_URL: 'https://project-ref.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_server_only',
    SUPABASE_STORAGE_BUCKET: 'mausam-media',
  })
  assert.deepEqual(configured.supabaseStorage, {
    url: 'https://project-ref.supabase.co',
    secretKey: 'sb_secret_server_only',
    bucket: 'mausam-media',
  })
  assert.throws(() => loadConfig({ APP_MODE: 'preview', SUPABASE_URL: 'https://project-ref.supabase.co' }), /configure all/i)
  assert.throws(() => loadConfig({
    APP_MODE: 'preview', SUPABASE_URL: 'https://project-ref.supabase.co',
    SUPABASE_SECRET_KEY: 'server-only', SUPABASE_STORAGE_BUCKET: 'bad bucket',
  }), /SUPABASE_STORAGE_BUCKET/i)
})

test('Razorpay key mode must match the explicitly selected checkout mode', () => {
  const environment = (mode: 'test' | 'live', keyId: string) => ({
    APP_MODE: mode,
    PUBLIC_ORIGIN: 'https://shop.example',
    DATABASE_URL: 'postgresql://shop:password@localhost:5432/shop_test',
    SESSION_SECRET: 's'.repeat(48),
    JOB_RUNNER_SECRET: 'j'.repeat(48),
    RAZORPAY_KEY_ID: keyId,
    RAZORPAY_KEY_SECRET: 'secret',
    RAZORPAY_WEBHOOK_SECRET: 'webhook-secret',
    SUPABASE_URL: 'https://project-ref.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_server_only',
    ...(mode === 'live' ? {
      SMTP_HOST: 'smtp.example',
      SMTP_PORT: '465',
      SMTP_USER: 'shop@example.com',
      SMTP_PASSWORD: 'smtp-password',
      SMTP_FROM: 'shop@example.com',
    } : {}),
  })

  assert.throws(() => loadConfig(environment('test', 'rzp_live_key')), /test-mode Razorpay key/i)
  assert.throws(() => loadConfig(environment('live', 'rzp_test_key')), /live-mode Razorpay key/i)
  assert.equal(loadConfig(environment('test', 'rzp_test_key')).mode, 'test')
  assert.equal(loadConfig(environment('live', 'rzp_live_key')).mode, 'live')
})
