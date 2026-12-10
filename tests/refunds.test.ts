import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calculateRefundStatus } from '../server/checkout/refunds.ts'

test('refund status is independent from captured payment and fulfilment states', () => {
  assert.equal(calculateRefundStatus(10000, 0, 0, 0), 'none')
  assert.equal(calculateRefundStatus(10000, 0, 1, 0), 'processing')
  assert.equal(calculateRefundStatus(10000, 0, 0, 1), 'failed')
  assert.equal(calculateRefundStatus(10000, 2500, 0, 0), 'partially_refunded')
  assert.equal(calculateRefundStatus(10000, 10000, 0, 0), 'refunded')
  assert.equal(calculateRefundStatus(10000, 10001, 0, 0), 'exception')
})

test('refund accounting uses captured provider payments, including duplicate captures', () => {
  assert.equal(calculateRefundStatus(20000, 10000, 0, 0), 'partially_refunded')
  assert.equal(calculateRefundStatus(20000, 20000, 0, 0), 'refunded')
})
