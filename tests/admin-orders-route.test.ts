import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'
import { loadConfig } from '../server/config.ts'
import { createApp } from '../server/app.ts'

test('admin order list rejects invalid filters before querying orders', async () => {
  const secret = 's'.repeat(48)
  const sessionToken = 'order-list-admin-session-token-123456'
  let orderListQueried = false
  const pool = {
    async execute(sql: string) {
      if (sql.includes('FROM sessions s LEFT JOIN users u')) {
        return [[{
          session_id: 'admin-session', user_id: 'admin-user', expires_at: new Date(Date.now() + 60_000),
          email: 'owner@example.com', role: 'admin', email_verified_at: new Date(), disabled_at: null,
        }], undefined]
      }
      if (/FROM orders\b/.test(sql)) {
        orderListQueried = true
        return [[], undefined]
      }
      return [[], undefined]
    },
  } as never
  const app = createApp({
    config: loadConfig({
      APP_MODE: 'preview',
      PUBLIC_ORIGIN: 'https://mausamart.com',
      SESSION_SECRET: secret,
      DATABASE_URL: 'postgresql://test:password@127.0.0.1:5432/mausam_test',
    }),
    pool,
  })
  const server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const endpoint = `http://127.0.0.1:${address.port}/api/admin/orders`

  try {
    const invalidPayment = await fetch(`${endpoint}?payment=paid%20OR%201%3D1`, {
      headers: { Cookie: `__Host-mausam.sid=${sessionToken}` },
    })
    assert.equal(invalidPayment.status, 400)
    assert.deepEqual(await invalidPayment.json(), { error: 'The payment order-list filter is invalid.' })

    const invalidSort = await fetch(`${endpoint}?sort=created_at%3Bdrop%20table`, {
      headers: { Cookie: `__Host-mausam.sid=${sessionToken}` },
    })
    assert.equal(invalidSort.status, 400)
    assert.equal(orderListQueried, false)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})
