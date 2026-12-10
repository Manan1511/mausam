import test from 'node:test'
import assert from 'node:assert/strict'
import { isExistingOrderSafeToRetry, type PreparedAttempt } from '../server/checkout/service.ts'
import type { RazorpayOrder, RazorpayPayment } from '../server/checkout/razorpay.ts'

const attempt: PreparedAttempt = { attemptId: 'attempt', orderId: 'order', receipt: 'receipt', amountPaise: 10000, status: 'pending', razorpayOrderId: 'order_rzp', expiresAt: new Date(Date.now() + 60_000), createdNow: false }
const order: RazorpayOrder = { id: 'order_rzp', receipt: 'receipt', amount: 10000, amountPaid: 0, currency: 'INR', status: 'created' }
const payment: RazorpayPayment = { id: 'pay_1', order_id: 'order_rzp', amount: 10000, currency: 'INR', status: 'authorized', captured: false }
const client = (providerOrder: RazorpayOrder, payments: RazorpayPayment[] = []) => ({ fetchOrder: async () => providerOrder, fetchOrderPayments: async () => payments })

test('only a matching unexpired untouched Razorpay order can be retried', async () => {
  assert.equal(await isExistingOrderSafeToRetry(client(order), attempt), true)
  assert.equal(await isExistingOrderSafeToRetry(client({ ...order, status: 'paid', amountPaid: 10000 }), attempt), false)
  assert.equal(await isExistingOrderSafeToRetry(client({ ...order, receipt: 'other' }), attempt), false)
  assert.equal(await isExistingOrderSafeToRetry(client(order, [payment]), attempt), false)
  assert.equal(await isExistingOrderSafeToRetry(client(order), { ...attempt, status: 'authorized' }), false)
  assert.equal(await isExistingOrderSafeToRetry(client(order), { ...attempt, expiresAt: new Date(0) }), false)
  await assert.rejects(isExistingOrderSafeToRetry({ fetchOrder: async () => { throw new Error('offline') }, fetchOrderPayments: async () => [] }, attempt))
})
