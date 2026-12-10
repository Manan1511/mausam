import assert from 'node:assert/strict'
import test from 'node:test'
import { mutateCart, StorefrontError } from '../server/storefront/service.ts'

test('cart adds and quantity updates check reservations after locking the variant', async () => {
  for (const action of ['add', 'update'] as const) {
    const statements: string[] = []
    const connection = {
      async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
      async execute(sql: string) {
        statements.push(sql)
        if (sql.includes('FROM carts') && (sql.includes('WHERE session_id') || sql.includes('WHERE id = ? AND session_id'))) return [[{ id: 'cart-1', session_id: 'session-1', user_id: null, revision: 0 }], []]
        if (sql.includes('FROM checkout_attempts WHERE cart_id')) return [[], []]
        if (sql.includes('JOIN products p ON p.id = v.product_id') && sql.includes('FOR UPDATE')) return [[{ stock_quantity: 5, status: 'published', is_active: 1 }], []]
        if (sql.includes('FROM inventory_reservations')) { assert.doesNotMatch(sql, /FOR UPDATE/i); return [[{ quantity: 1 }], []] }
        if (sql.includes('SELECT quantity FROM cart_lines')) return [[], []]
        if (sql.includes('FROM cart_lines cl JOIN')) return [[], []]
        return [{ affectedRows: 1 }, []]
      },
    }
    const pool = { async getConnection() { return connection } } as never
    await mutateCart(pool, { id: 'session-1', userId: null }, action === 'add'
      ? { action, variantId: 'variant-1', quantity: 1 }
      : { action, cartId: 'cart-1', lineId: 'variant-1', quantity: 2 })
    const lockIndex = statements.findIndex((sql) => sql.includes('JOIN products p ON p.id = v.product_id') && sql.includes('FOR UPDATE'))
    const reservationIndex = statements.findIndex((sql) => sql.includes('FROM inventory_reservations'))
    assert.ok(lockIndex >= 0 && reservationIndex > lockIndex)
  }
})

test('a crafted cart request cannot add an inactive variant', async () => {
  let insertedLine = false
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql: string) {
      if (sql.includes('FROM carts') && sql.includes('WHERE session_id')) {
        return [[{ id: 'cart-1', session_id: 'session-1', user_id: null, revision: 0 }], []]
      }
      if (sql.includes('FROM checkout_attempts WHERE cart_id')) return [[], []]
      if (sql.includes('FROM cart_lines cl JOIN')) return [[], []]
      if (sql.includes('JOIN products p ON p.id = v.product_id')) {
        return [[{ stock_quantity: 5, status: 'published', is_active: 0 }], []]
      }
      if (sql.includes('FROM inventory_reservations')) return [[{ quantity: 0 }], []]
      if (sql.includes('INSERT INTO cart_lines')) insertedLine = true
      return [{ affectedRows: 1 }, []]
    },
  }
  const pool = { async getConnection() { return connection } } as never

  await assert.rejects(
    mutateCart(pool, { id: 'session-1', userId: null }, { action: 'add', variantId: 'variant-inactive', quantity: 1 }),
    (error: unknown) => error instanceof StorefrontError && error.code === 'out_of_stock',
  )
  assert.equal(insertedLine, false)
})

test('reading a converted cart recovers with a fresh cart for the same session', async () => {
  let createdCartId = ''
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql: string, values: unknown[] = []) {
      if (sql.includes('WHERE id = ? AND session_id = ?')) return [[], []]
      if (sql.includes('WHERE session_id = ? AND status = \'active\'')) return [[], []]
      if (sql.includes('INSERT INTO carts')) {
        createdCartId = String(values[0])
        return [{ affectedRows: 1 }, []]
      }
      if (sql.includes('FROM cart_lines cl JOIN')) return [[], []]
      return [{ affectedRows: 1 }, []]
    },
  }
  const pool = { async getConnection() { return connection } } as never

  const cart = await mutateCart(pool, { id: 'session-1', userId: null }, { action: 'read', cartId: 'converted-cart' })

  assert.ok(createdCartId)
  assert.notEqual(cart.id, 'converted-cart')
  assert.equal(cart.id, createdCartId)
  assert.deepEqual(cart.lines, [])
})
