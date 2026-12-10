import assert from 'node:assert/strict'
import test from 'node:test'
import { applyVerifiedPayment } from '../server/checkout/reconcile.ts'

test('a failed provider payment keeps its reservation until the whole order is reconciled', async () => {
  const connectionStatements: string[] = []
  const poolStatements: string[] = []
  const attempt = {
    attempt_id: 'attempt-1', order_id: 'order-1', cart_id: 'cart-1', receipt: 'receipt-1',
    razorpay_order_id: 'order_1', attempt_status: 'pending', attempt_amount_paise: 1000,
    order_number: 'MA-123', order_total_paise: 1000, order_payment_status: 'pending',
    order_fulfillment_status: 'unfulfilled', user_id: null, session_id: 'session-1',
  }
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql: string) {
      connectionStatements.push(sql)
      if (sql.includes('FROM checkout_attempts a JOIN orders')) return [[attempt], {}]
      if (sql.includes('SELECT status FROM payment_records')) return [[], {}]
      if (sql.includes('COUNT(*) AS count FROM payment_records')) return [[{ count: 0 }], {}]
      return [{ affectedRows: 1 }, {}]
    },
  }
  const pool = {
    async getConnection() { return connection },
    async execute(sql: string) { poolStatements.push(sql); return [{ affectedRows: 1 }, {}] },
  }

  const result = await applyVerifiedPayment(pool as never, 'attempt-1', {
    id: 'pay_failed', order_id: 'order_1', amount: 1000, currency: 'INR', status: 'failed', captured: false,
  }, 'https://mausam.example')

  assert.equal(result, 'failed')
  assert.equal(connectionStatements.some((sql) => sql.includes("status = 'released'")), false)
  assert.equal(connectionStatements.some((sql) => sql.includes("status = 'failed'")), false)
  assert.equal(connectionStatements.some((sql) => sql.includes("payment_status = 'failed'")), false)
  assert.ok(poolStatements.some((sql) => sql.includes("'checkout.reconcile'")))
})

test('a payment amount mismatch is flagged for payment review without marking inventory broken', async () => {
  const statements: string[] = []
  let inventoryException = false
  const attempt = {
    attempt_id: 'attempt-1', order_id: 'order-1', cart_id: 'cart-1', receipt: 'receipt-1',
    razorpay_order_id: 'order_1', attempt_status: 'pending', attempt_amount_paise: 1000,
    order_number: 'MA-123', order_total_paise: 1000, order_payment_status: 'pending',
    order_fulfillment_status: 'unfulfilled', user_id: null, session_id: 'session-1',
  }
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql: string) {
      statements.push(sql)
      if (sql.includes('FROM checkout_attempts a JOIN orders')) return [[attempt], {}]
      if (sql.includes('SELECT status FROM payment_records')) return [[], {}]
      if (sql.includes('UPDATE orders') && sql.includes('inventory_exception = 1')) inventoryException = true
      return [{ affectedRows: 1 }, {}]
    },
  }
  const pool = {
    async getConnection() { return connection },
    async execute(sql: string) { statements.push(sql); return [{ affectedRows: 1 }, {}] },
  }

  const result = await applyVerifiedPayment(pool as never, 'attempt-1', {
    id: 'pay_1', order_id: 'order_1', amount: 1200, currency: 'INR', status: 'captured', captured: true,
  }, 'https://mausam.example')

  assert.equal(result, 'payment_exception')
  assert.equal(inventoryException, false)
  assert.ok(statements.some((sql) => sql.includes("payment_status = 'payment_exception'")))
})

test('a captured payment with missing reservations becomes a paid inventory fulfilment exception', async () => {
  const statements: string[] = []
  const attempt = {
    attempt_id: 'attempt-1', order_id: 'order-1', cart_id: 'cart-1', receipt: 'receipt-1',
    razorpay_order_id: 'order_1', attempt_status: 'pending', attempt_amount_paise: 1000,
    order_number: 'MA-123', order_total_paise: 1000, order_payment_status: 'pending',
    order_fulfillment_status: 'unfulfilled', user_id: null, session_id: 'session-1',
  }
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql: string) {
      statements.push(sql)
      if (sql.includes('FROM checkout_attempts a JOIN orders')) return [[attempt], {}]
      if (sql.includes('SELECT status FROM payment_records')) return [[], {}]
      if (sql.includes('SUM(amount_paise) AS captured_paise')) return [[{ captured_paise: 1000 }], {}]
      if (sql.includes('FROM inventory_reservations')) return [[], {}]
      return [{ affectedRows: 1 }, {}]
    },
  }
  const pool = {
    async getConnection() { return connection },
    async execute(sql: string) { statements.push(sql); return [{ affectedRows: 1 }, {}] },
  }

  const result = await applyVerifiedPayment(pool as never, 'attempt-1', {
    id: 'pay_1', order_id: 'order_1', amount: 1000, currency: 'INR', status: 'captured', captured: true,
  }, 'https://mausam.example')

  assert.equal(result, 'inventory_exception')
  assert.ok(statements.some((sql) => sql.includes("payment_status = 'paid_inventory_exception'")))
  assert.ok(statements.some((sql) => sql.includes("fulfillment_status = 'exception'")))
  assert.ok(statements.some((sql) => sql.includes('INSERT INTO guest_order_tokens')))
  assert.ok(statements.some((sql) => sql.includes("'order-confirmation'")))
})
