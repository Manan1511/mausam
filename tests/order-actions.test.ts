import assert from 'node:assert/strict'
import test from 'node:test'
import { canCancelOrder, cancellationRefundNotice } from '../src/admin/orderActions.ts'

test('paid orders cannot be cancelled until a full Razorpay refund is synchronized', () => {
  assert.equal(canCancelOrder('unfulfilled', 'paid', 'none'), false)
  assert.equal(canCancelOrder('processing', 'paid', 'processing'), false)
  assert.equal(canCancelOrder('unfulfilled', 'paid', 'refunded'), true)
  assert.equal(canCancelOrder('unfulfilled', 'failed', 'none'), true)
  assert.equal(canCancelOrder('shipped', 'paid', 'refunded'), false)
  assert.match(cancellationRefundNotice('paid', 'none') ?? '', /full refund.*Razorpay/i)
  assert.equal(cancellationRefundNotice('failed', 'none'), null)
})
