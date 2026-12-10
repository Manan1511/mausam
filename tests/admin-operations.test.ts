import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  validateAdminSetting,
  validateFulfillmentMutation,
  validateFulfillmentTransition,
  validateRefundRestock,
} from '../server/admin/operationsValidation.ts'

test('shipping settings accept only bounded INR delivery settings and Indian postal codes', () => {
  assert.deepEqual(validateAdminSetting('shipping', {
    enabled: true,
    flatRatePaise: 8000,
    freeShippingThresholdPaise: 150000,
    serviceRegions: ['IN'],
    allowedPostalCodes: ['560001', '110001'],
  }), {
    enabled: true,
    flatRatePaise: 8000,
    freeShippingThresholdPaise: 150000,
    serviceRegions: ['IN'],
    allowedPostalCodes: ['560001', '110001'],
  })
  assert.throws(() => validateAdminSetting('shipping', {
    enabled: true,
    flatRatePaise: -1,
    freeShippingThresholdPaise: null,
    serviceRegions: ['IN'],
    allowedPostalCodes: [],
  }), /shipping/i)
  assert.throws(() => validateAdminSetting('shipping', {
    enabled: true,
    flatRatePaise: 0,
    freeShippingThresholdPaise: null,
    serviceRegions: ['US'],
    allowedPostalCodes: [],
  }), /India/i)
  assert.throws(() => validateAdminSetting('shipping', {
    enabled: true,
    flatRatePaise: 0,
    freeShippingThresholdPaise: null,
    serviceRegions: ['IN'],
    allowedPostalCodes: ['012345'],
  }), /postal/i)
})

test('tax, contact, and policy settings are validated before persistence', () => {
  assert.deepEqual(validateAdminSetting('tax', { inclusive: true, rateBasisPoints: 1800 }), {
    inclusive: true,
    rateBasisPoints: 1800,
  })
  assert.throws(() => validateAdminSetting('tax', { inclusive: false, rateBasisPoints: 50001 }), /tax/i)
  assert.throws(() => validateAdminSetting('contact', { email: 'not-an-email', phone: '', whatsapp: '' }), /email/i)
  assert.throws(() => validateAdminSetting('policies', { shipping: 'x'.repeat(20001), returns: '', privacy: '', terms: '' }), /policy/i)
  assert.throws(() => validateAdminSetting('unknown', {}), /setting/i)
})

test('fulfilment input validates tracking URLs and cancellation reasons', () => {
  assert.deepEqual(validateFulfillmentMutation({ action: 'shipped', trackingNumber: 'TRACK-123', trackingUrl: 'https://track.example/123' }), {
    action: 'shipped',
    trackingNumber: 'TRACK-123',
    trackingUrl: 'https://track.example/123',
    reason: null,
  })
  assert.throws(() => validateFulfillmentMutation({ action: 'shipped', trackingUrl: 'javascript:alert(1)' }), /tracking/i)
  assert.throws(() => validateFulfillmentMutation({ action: 'cancelled', reason: ' ' }), /reason/i)
})

test('fulfilment transitions require captured payment and never conflate payment with shipment', () => {
  assert.equal(validateFulfillmentTransition('unfulfilled', 'paid', 'shipped'), 'shipped')
  assert.throws(() => validateFulfillmentTransition('unfulfilled', 'pending', 'shipped'), /captured payment/i)
  assert.throws(() => validateFulfillmentTransition('unfulfilled', 'paid', 'delivered'), /shipped/i)
  assert.equal(validateFulfillmentTransition('shipped', 'partially_refunded', 'delivered'), 'delivered')
  assert.equal(validateFulfillmentTransition('unfulfilled', 'paid', 'cancelled', 'refunded'), 'cancelled')
  assert.throws(() => validateFulfillmentTransition('unfulfilled', 'pending', 'cancelled'), /resolve payment/i)
  assert.throws(() => validateFulfillmentTransition('cancelled', 'paid', 'shipped'), /transition/i)
})

test('cancelling a paid order requires a synchronized full refund', () => {
  assert.throws(() => validateFulfillmentTransition('unfulfilled', 'paid', 'cancelled'), /full refund/i)
  assert.throws(() => validateFulfillmentTransition('processing', 'partially_refunded', 'cancelled', 'processing'), /full refund/i)
  assert.equal(validateFulfillmentTransition('unfulfilled', 'paid', 'cancelled', 'refunded'), 'cancelled')
  assert.equal(validateFulfillmentTransition('unfulfilled', 'failed', 'cancelled'), 'cancelled')
})

test('refund restock input requires unique variant IDs and bounded positive quantities', () => {
  assert.deepEqual(validateRefundRestock({ items: [
    { variantId: 'e5c324dd-f90c-4a02-8a1b-0f8312b873aa', quantity: 2 },
  ] }), [{ variantId: 'e5c324dd-f90c-4a02-8a1b-0f8312b873aa', quantity: 2 }])
  assert.throws(() => validateRefundRestock({ items: [] }), /item/i)
  assert.throws(() => validateRefundRestock({ items: [
    { variantId: 'e5c324dd-f90c-4a02-8a1b-0f8312b873aa', quantity: 1 },
    { variantId: 'e5c324dd-f90c-4a02-8a1b-0f8312b873aa', quantity: 2 },
  ] }), /unique/i)
})
