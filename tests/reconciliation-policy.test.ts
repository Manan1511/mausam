import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CHECKOUT_RESERVATION_MINUTES,
  PAYMENT_REVIEW_DELAY_MS,
  hasResolvedPaymentOutcome,
  hasUnresolvedPaymentOutcome,
  reconcileEveryProviderPayment,
  shouldEscalateUnresolvedPayment,
} from '../server/checkout/reconciliationPolicy.ts'

test('payment reconciliation is scheduled when the reservation expires, not 30 minutes later', () => {
  assert.equal(CHECKOUT_RESERVATION_MINUTES, 15)
})

test('all provider payments are reconciled even after one is captured', async () => {
  const visited: string[] = []
  const outcomes = await reconcileEveryProviderPayment(
    [{ id: 'pay-captured' }, { id: 'pay-duplicate' }],
    async (paymentId) => {
      visited.push(paymentId)
      return paymentId === 'pay-captured' ? 'captured' : 'overpaid'
    },
  )

  assert.deepEqual(visited, ['pay-captured', 'pay-duplicate'])
  assert.deepEqual(outcomes, ['captured', 'overpaid'])
  assert.equal(hasResolvedPaymentOutcome(outcomes), true)
})

test('uncertain and authorized provider states remain retryable', () => {
  assert.equal(hasUnresolvedPaymentOutcome(['failed', 'authorized']), true)
  assert.equal(hasUnresolvedPaymentOutcome(['captured', 'failed']), false)
  assert.equal(shouldEscalateUnresolvedPayment(PAYMENT_REVIEW_DELAY_MS - 1), false)
  assert.equal(shouldEscalateUnresolvedPayment(PAYMENT_REVIEW_DELAY_MS), true)
})
