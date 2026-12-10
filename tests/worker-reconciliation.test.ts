import assert from 'node:assert/strict'
import test from 'node:test'
import { reconcileCheckoutAttempt } from '../server/jobs/worker.ts'

test('a previously failed checkout is still reconciled with Razorpay', async () => {
  let providerReads = 0
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql: string) {
      if (sql.includes('SELECT status FROM checkout_attempts')) return [[{ status: 'failed' }], {}]
      return [{ affectedRows: 1 }, {}]
    },
  }
  const pool = {
    async execute() {
      return [[{
        id: 'attempt-1', order_id: 'order-1', receipt: 'receipt-1', razorpay_order_id: 'rzp_order_1',
        attempt_status: 'failed', amount_paise: 1000, order_number: 'MA-123', payment_status: 'failed',
      }], {}]
    },
    async getConnection() { return connection },
  }
  const client = {
    async fetchOrder() {
      providerReads += 1
      return {
        id: 'rzp_order_1', amount: 1000, amountPaid: 0, currency: 'INR', receipt: 'receipt-1',
        status: 'created',
      }
    },
    async fetchOrderPayments() { return [] },
  }

  const outcome = await reconcileCheckoutAttempt(pool as never, client as never, 'attempt-1', 'https://shop.example')

  assert.equal(outcome, 'done')
  assert.equal(providerReads, 1)
})

test('an attempted Razorpay order with no visible payment remains unresolved', async () => {
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql: string) {
      if (sql.includes('TIMESTAMPDIFF')) return [[{ age_ms: 60_000 }], {}]
      return [{ affectedRows: 1 }, {}]
    },
  }
  const pool = {
    async execute() {
      return [[{
        id: 'attempt-2', order_id: 'order-2', receipt: 'receipt-2', razorpay_order_id: 'rzp_order_2',
        attempt_status: 'pending', amount_paise: 1800, order_number: 'MA-124', payment_status: 'pending',
      }], {}]
    },
    async getConnection() { return connection },
  }
  const client = {
    async fetchOrder() {
      return {
        id: 'rzp_order_2', amount: 1800, amountPaid: 0, currency: 'INR', receipt: 'receipt-2',
        status: 'attempted',
      }
    },
    async fetchOrderPayments() { return [] },
  }

  const outcome = await reconcileCheckoutAttempt(pool as never, client as never, 'attempt-2', 'https://shop.example')

  assert.equal(outcome, 'retry')
})
