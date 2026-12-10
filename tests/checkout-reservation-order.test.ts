import assert from 'node:assert/strict'
import test from 'node:test'
import { quoteCheckout, prepareCheckout } from '../server/checkout/service.ts'

test('checkout inserts its attempt before rows that reference it as reservations', async () => {
  const insertedAttempts = new Set<string>()
  const reservations: Array<{ attemptId: string; variantId: string; quantity: number }> = []
  const settings = [
    { setting_key: 'shipping', value_json: JSON.stringify({ enabled: true, flatRatePaise: 0, serviceRegions: ['IN'], allowedPostalCodes: [] }) },
    { setting_key: 'tax', value_json: JSON.stringify({ inclusive: true, rateBasisPoints: 0 }) },
  ]
  const quoteLine = {
    variant_id: 'variant-1', product_id: 'product-1', handle: 'botanical-candle',
    product_title: 'Botanical Candle', category: 'candles', variant_title: 'Standard', sku: 'CANDLE-1',
    image_url: '/images/candle.webp', quantity: 1, price_paise: 245000, stock_quantity: 5,
    is_active: 1, product_status: 'published', reserved_quantity: 0,
  }
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql: string, values: unknown[] = []) {
      if (sql.includes('FROM sessions WHERE')) return [[{ id: 'session-1' }], []]
      if (sql.includes('FROM carts')) return [[{ id: 'cart-1', revision: 1, user_id: null, status: 'active' }], []]
      if (sql.includes('FROM checkout_attempts a WHERE')) return [[], []]
      if (sql.includes('FROM checkout_attempts a JOIN carts c')) return [[], []]
      if (sql.includes('FROM site_settings')) return [settings, []]
      if (sql.includes('FROM cart_lines cl JOIN product_variants')) {
        if (sql.includes('reserved_quantity')) assert.match(sql, /CAST\(\? AS TEXT\) IS NULL/)
        return [[quoteLine], []]
      }
      if (sql.includes('INSERT INTO checkout_attempts')) {
        insertedAttempts.add(String(values[0]))
        return [{ affectedRows: 1 }, []]
      }
      if (sql.includes('INSERT INTO inventory_reservations')) {
        const attemptId = String(values[1])
        if (!insertedAttempts.has(attemptId)) {
          throw Object.assign(new Error('Cannot add or update a child row: a foreign key constraint fails'), {
            code: 'ER_NO_REFERENCED_ROW_2',
          })
        }
        reservations.push({ attemptId, variantId: String(values[2]), quantity: Number(values[3]) })
        return [{ affectedRows: 1 }, []]
      }
      return [{ affectedRows: 1 }, []]
    },
  }
  const pool = { async getConnection() { return connection } } as never
  const session = { id: 'session-1', user: null }
  const checkoutInput = {
    cartId: 'cart-1', email: 'guest@example.test', phone: '+919876543210',
    address: {
      recipientName: 'Asha Rao', phone: '+919876543210', line1: '12 Rose Lane', line2: '',
      city: 'Mumbai', state: 'Maharashtra', postalCode: '400001', countryCode: 'IN', isDefault: false,
    },
  }

  const quote = await quoteCheckout(pool, session, checkoutInput)
  const prepared = await prepareCheckout(pool, session, { ...checkoutInput, quoteFingerprint: quote.fingerprint })

  assert.equal(prepared.attempt.createdNow, true)
  assert.deepEqual(reservations, [{ attemptId: prepared.attempt.attemptId, variantId: 'variant-1', quantity: 1 }])
})
