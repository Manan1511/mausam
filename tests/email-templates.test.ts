import assert from 'node:assert/strict'
import test from 'node:test'
import { renderOutboxEmail } from '../server/jobs/emailTemplates.js'
import { retryDelayMs } from '../server/jobs/retry.js'

test('email templates escape merchant/customer data and reject unsafe action URLs', () => {
  const message = renderOutboxEmail('order-confirmation', {
    orderNumber: '<MA-123>',
    orderUrl: 'javascript:alert(1)',
  })

  assert.equal(message.subject.includes('<'), false)
  assert.match(message.html, /&lt;MA-123&gt;/)
  assert.doesNotMatch(message.html, /javascript:/i)
  assert.match(message.text, /MA-123/)
})

test('guest order confirmation includes a safe private status link in HTML and plain text', () => {
  const orderUrl = 'https://mausam.example/order/lookup?token=opaque-token'
  const message = renderOutboxEmail('order-confirmation', { orderNumber: 'MA-123', orderUrl })

  assert.match(message.html, /View your order status/)
  assert.match(message.text, new RegExp(orderUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
})

test('verification and recovery email links only accept absolute HTTP(S) URLs', () => {
  assert.throws(() => renderOutboxEmail('verify-email', { actionUrl: 'data:text/html,hello' }))
  assert.throws(() => renderOutboxEmail('password-reset', { actionUrl: '//example.com/reset' }))
  assert.match(renderOutboxEmail('verify-email', { actionUrl: 'https://mausam.example/verify?token=abc' }).html, /https:\/\/mausam\.example/)
})

test('newsletter confirmation exposes a safe unsubscribe link and neutral resubscription status', () => {
  const confirmation = renderOutboxEmail('newsletter-confirmation', {
    unsubscribeUrl: 'https://mausam.example/newsletter/unsubscribe?token=abc',
  })
  assert.match(confirmation.html, /newsletter\/unsubscribe\?token=abc/)
  assert.throws(() => renderOutboxEmail('newsletter-confirmation', { unsubscribeUrl: 'javascript:alert(1)' }))
  assert.match(renderOutboxEmail('newsletter-unsubscribed', {}).text, /You have been unsubscribed/)
})

test('shipment notices can be sent when manual fulfilment has no carrier tracking number', () => {
  const email = renderOutboxEmail('shipment-confirmation', { orderNumber: 'MA-1002', trackingNumber: null })
  assert.match(email.text, /MA-1002 has shipped/)
  assert.doesNotMatch(email.html, /Tracking number:<\/p>/)
})

test('job retry delay grows exponentially and caps at the configured ceiling', () => {
  assert.equal(retryDelayMs(1), 1_000)
  assert.equal(retryDelayMs(2), 2_000)
  assert.equal(retryDelayMs(20), 15 * 60_000)
  assert.equal(retryDelayMs(-1), 1_000)
})
