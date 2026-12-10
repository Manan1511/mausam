import assert from 'node:assert/strict'
import test from 'node:test'
import { RazorpayClient, RazorpayRequestError } from '../server/checkout/razorpay.ts'

test('Razorpay order creation uses INR paise, an idempotent receipt, and server credentials', async () => {
  const requests: Array<{ url: string; init: RequestInit }> = []
  const client = new RazorpayClient('rzp_test_public', 'secret-value', async (input, init) => {
    requests.push({ url: String(input), init: init ?? {} })
    return new Response(JSON.stringify({ id: 'order_123', amount: 12500, currency: 'INR', receipt: 'ma-test-1', status: 'created' }), { status: 200 })
  })

  const order = await client.createOrder({ amountPaise: 12500, receipt: 'ma-test-1', notes: { orderId: 'local-1' } })
  assert.equal(order.id, 'order_123')
  assert.equal(order.amount, 12500)
  const request = requests[0]
  assert.ok(request)
  assert.equal(request.url, 'https://api.razorpay.com/v1/orders')
  assert.equal(new Headers(request.init.headers).get('authorization'), `Basic ${Buffer.from('rzp_test_public:secret-value').toString('base64')}`)
  assert.deepEqual(JSON.parse(String(request.init.body)), {
    amount: 12500,
    currency: 'INR',
    receipt: 'ma-test-1',
    notes: { orderId: 'local-1' },
  })
})

test('payment reconciliation can fetch every Razorpay payment attached to a server order', async () => {
  const requests: string[] = []
  const client = new RazorpayClient('key', 'secret', async (input) => {
    requests.push(String(input))
    return new Response(JSON.stringify({ items: [
      { id: 'pay_1', order_id: 'order_1', amount: 12500, currency: 'INR', status: 'captured', captured: true },
      { id: 'pay_2', order_id: 'order_1', amount: 12500, currency: 'INR', status: 'failed', captured: false },
    ] }), { status: 200 })
  })

  const payments = await client.fetchOrderPayments('order_1')
  assert.equal(requests[0], 'https://api.razorpay.com/v1/orders/order_1/payments')
  assert.deepEqual(payments.map((payment) => payment.id), ['pay_1', 'pay_2'])
  assert.equal(payments[0]?.captured, true)
})

test('ambiguous Razorpay order creation recovers the order by receipt before retrying', async () => {
  const requests: string[] = []
  const client = new RazorpayClient('key', 'secret-value', async (input) => {
    const url = String(input)
    requests.push(url)
    if (url.endsWith('/orders')) return new Response('{}', { status: 502 })
    return new Response(JSON.stringify({ items: [{ id: 'order_recovered', amount: 4500, currency: 'INR', receipt: 'ma-recover', status: 'created' }] }), { status: 200 })
  })

  const result = await client.createOrder({ amountPaise: 4500, receipt: 'ma-recover', notes: {} })
  assert.equal(result.id, 'order_recovered')
  assert.equal(requests.length, 2)
  assert.match(requests[1] ?? '', /receipt=ma-recover/)
})

test('Razorpay receipt recovery rejects a different amount instead of reusing it', async () => {
  const client = new RazorpayClient('key', 'secret-value', async (input) => {
    if (String(input).endsWith('/orders')) return new Response('{}', { status: 503 })
    return new Response(JSON.stringify({ items: [{ id: 'order_wrong', amount: 999, currency: 'INR', receipt: 'ma-wrong', status: 'created' }] }), { status: 200 })
  })

  await assert.rejects(
    client.createOrder({ amountPaise: 4500, receipt: 'ma-wrong', notes: {} }),
    (error: unknown) => error instanceof RazorpayRequestError && error.uncertain,
  )
})
