import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateQuoteTotals, fingerprintQuote } from '../server/checkout/quote.ts'

test('shipping thresholds and tax-inclusive prices are calculated with integer paise', () => {
  assert.deepEqual(calculateQuoteTotals(10_000, {
    enabled: true,
    flatRatePaise: 500,
    freeShippingThresholdPaise: 15_000,
    taxInclusive: true,
    taxRateBasisPoints: 1_800,
  }), { subtotalPaise: 10_000, shippingPaise: 500, taxPaise: 1_602, totalPaise: 10_500 })

  assert.deepEqual(calculateQuoteTotals(20_000, {
    enabled: true,
    flatRatePaise: 500,
    freeShippingThresholdPaise: 15_000,
    taxInclusive: false,
    taxRateBasisPoints: 1_800,
  }), { subtotalPaise: 20_000, shippingPaise: 0, taxPaise: 3_600, totalPaise: 23_600 })
})

test('checkout quote fingerprints include cart revision, destination, quantities, and prices', () => {
  const input = {
    cartRevision: 7,
    postalCode: '400001',
    lines: [{ variantId: 'v-1', quantity: 2, unitPricePaise: 1000 }],
    totals: { subtotalPaise: 2000, shippingPaise: 500, taxPaise: 0, totalPaise: 2500 },
  }
  const fingerprint = fingerprintQuote(input)
  assert.equal(fingerprint, fingerprintQuote(input))
  assert.notEqual(fingerprint, fingerprintQuote({ ...input, cartRevision: 8 }))
  assert.notEqual(fingerprint, fingerprintQuote({ ...input, postalCode: '110001' }))
})
