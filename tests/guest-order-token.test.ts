import assert from 'node:assert/strict'
import test from 'node:test'
import { createGuestOrderToken, hashGuestOrderToken } from '../server/account/guestOrderToken.ts'
import { readGuestOrder } from '../server/account/service.ts'

test('guest order access tokens are high-entropy, URL-safe, and stored as a digest', () => {
  const first = createGuestOrderToken()
  const second = createGuestOrderToken()

  assert.match(first.token, /^[A-Za-z\d_-]{43}$/)
  assert.notEqual(first.token, second.token)
  assert.equal(first.hash, hashGuestOrderToken(first.token))
  assert.notEqual(first.hash, first.token)
  assert.equal(hashGuestOrderToken('invalid'), null)
})

test('guest order lookup queries only the token digest and requires an active unexpired link', async () => {
  const access = createGuestOrderToken()
  let orderItemsRead = false
  const pool = {
    async execute(sql: string, values: unknown[] = []) {
      if (sql.includes('guest_order_tokens')) {
        assert.match(sql, /revoked_at IS NULL/)
        assert.match(sql, /expires_at > CURRENT_TIMESTAMP/)
        assert.equal(values[0], access.hash)
        assert.equal(values.includes(access.token), false)
        return [[{
          id: 'order-1', order_number: 'MA-123', currency: 'INR', total_paise: 12500,
          payment_status: 'paid', refund_status: 'none', fulfillment_status: 'unfulfilled',
          tracking_number: null, tracking_url: null, created_at: new Date('2026-10-10T10:00:00Z'),
        }], {}]
      }
      if (sql.includes('FROM order_items')) {
        orderItemsRead = true
        return [[{
          order_id: 'order-1', product_title: 'Rose Candle', variant_title: 'Standard',
          quantity: 1, unit_price_paise: 12500, image_url: '/images/rose.webp',
        }], {}]
      }
      throw new Error(`Unexpected query: ${sql}`)
    },
  }

  const order = await readGuestOrder(pool as never, access.token)
  assert.equal(order?.orderNumber, 'MA-123')
  assert.equal(order?.paymentStatus, 'paid')
  assert.equal(order?.items[0]?.title, 'Rose Candle')
  assert.equal(orderItemsRead, true)
})

test('malformed guest order tokens are rejected before any database query', async () => {
  let queried = false
  const pool = { async execute() { queried = true; return [[], {}] } }
  assert.equal(await readGuestOrder(pool as never, 'not-a-token'), null)
  assert.equal(queried, false)
})
