import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createSignedToken,
  createCsrfToken,
  hashPassword,
  verifyPassword,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  verifyCsrfToken,
  verifySignedToken,
} from '../server/domain/security.ts'

test('password hashes are salted and only verify the matching password', async () => {
  const first = await hashPassword('AtelierPassphrase1!')
  const second = await hashPassword('AtelierPassphrase1!')
  assert.notEqual(first, second)
  assert.equal(await verifyPassword('AtelierPassphrase1!', first), true)
  assert.equal(await verifyPassword('AtelierPassphrase2!', first), false)
})

test('signed tokens reject tampering and expiry', () => {
  const secret = 'this-test-secret-is-long-enough-for-hmac'
  const token = createSignedToken({ purpose: 'guest-order', orderId: 'order-1' }, secret, 2_000)
  assert.deepEqual(verifySignedToken(token, secret, 1_999), {
    purpose: 'guest-order', orderId: 'order-1', exp: 2_000,
  })
  assert.equal(verifySignedToken(token, secret, 2_000), null)
  assert.equal(verifySignedToken(`${token}x`, secret, 1_000), null)
})

test('CSRF tokens are bound to the HttpOnly session secret and stay stable for that session', () => {
  const session = 'opaque-session-cookie-value'
  const secret = 'this-test-secret-is-long-enough-for-hmac'
  const csrf = createCsrfToken(session, secret)
  assert.equal(createCsrfToken(session, secret), csrf)
  assert.notEqual(csrf, session)
  assert.equal(verifyCsrfToken(csrf, session, secret), true)
  assert.equal(verifyCsrfToken(csrf, 'another-session', secret), false)
  assert.equal(verifyCsrfToken(csrf, session, `${secret}!`), false)
})

test('Razorpay signatures use the payment order tuple and raw webhook bytes', () => {
  assert.equal(
    verifyRazorpayPaymentSignature(
      'order_123',
      'pay_456',
      '6c343620f1910da483982cf25b9dc33d709afdd25930f08964ef60b65aefa831',
      'test_secret',
    ),
    true,
  )
  assert.equal(
    verifyRazorpayWebhookSignature(
      Buffer.from('{"id":"evt_123","event":"payment.captured"}'),
      '206ab201a827f621d5df14120aba455b179c5a94fc069e56063a9df427e075ca',
      'test_secret',
    ),
    true,
  )
  assert.equal(verifyRazorpayPaymentSignature('order_123', 'pay_456', '00', 'test_secret'), false)
})
