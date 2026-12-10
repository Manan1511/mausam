import assert from 'node:assert/strict'
import test from 'node:test'
import { createCheckoutApi } from '../src/services/checkoutApi.ts'

test('checkout creation sends the server quote fingerprint rather than a browser total', async () => {
  const calls: Array<{ path: string; body: unknown }> = []
  const api = createCheckoutApi({
    async request<T>(path: string, init?: RequestInit): Promise<T> {
      calls.push({ path, body: init?.body ? JSON.parse(String(init.body)) as unknown : null })
      return { quote: { cartId: 'cart-1', fingerprint: 'a'.repeat(64) } } as T
    },
  })
  const details = { email: 'buyer@example.com', phone: '9876543210', address: {} }

  await api.createOrder(details, 'cart-1', 'a'.repeat(64))
  assert.deepEqual(calls[0], {
    path: '/api/checkout/orders',
    body: { ...details, cartId: 'cart-1', quoteFingerprint: 'a'.repeat(64) },
  })
})

test('payment verification forwards only provider identifiers and signature to the server', async () => {
  const calls: Array<{ path: string; body: unknown }> = []
  const api = createCheckoutApi({
    async request<T>(path: string, init?: RequestInit): Promise<T> {
      calls.push({ path, body: init?.body ? JSON.parse(String(init.body)) as unknown : null })
      return {} as T
    },
  })
  await api.verify({ attemptId: 'attempt-1', razorpayOrderId: 'order_1', razorpayPaymentId: 'pay_1', razorpaySignature: 'sig' })
  assert.deepEqual(calls[0], {
    path: '/api/checkout/verify',
    body: { attemptId: 'attempt-1', razorpayOrderId: 'order_1', razorpayPaymentId: 'pay_1', razorpaySignature: 'sig' },
  })
})
