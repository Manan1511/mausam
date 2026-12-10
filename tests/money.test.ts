import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateLineTotal, calculateSubtotal, formatPaise, parseRupeesToPaise } from '../server/domain/money.ts'

test('parseRupeesToPaise converts decimal rupees without floating-point drift', () => {
  assert.equal(parseRupeesToPaise('2450.00'), 245000)
  assert.equal(parseRupeesToPaise('0.01'), 1)
  assert.equal(parseRupeesToPaise('18'), 1800)
})

test('parseRupeesToPaise rejects negative, malformed, and sub-paise amounts', () => {
  for (const value of ['-1.00', '1.001', '₹10', 'NaN', '']) {
    assert.throws(() => parseRupeesToPaise(value), { name: 'TypeError' })
  }
})

test('checkout totals use integer paise and reject invalid quantities', () => {
  assert.equal(calculateLineTotal(245001, 3), 735003)
  assert.equal(calculateSubtotal([{ unitPricePaise: 245001, quantity: 3 }, { unitPricePaise: 99, quantity: 1 }]), 735102)
  assert.throws(() => calculateLineTotal(100, 0), { name: 'RangeError' })
  assert.throws(() => calculateLineTotal(100, 100), { name: 'RangeError' })
  assert.throws(() => calculateLineTotal(0.1, 1), { name: 'TypeError' })
})

test('paise formatting emits a canonical two-decimal rupee string', () => {
  assert.equal(formatPaise(0), '0.00')
  assert.equal(formatPaise(1), '0.01')
  assert.equal(formatPaise(12_345), '123.45')
  assert.throws(() => formatPaise(-1), /paise/i)
  assert.throws(() => formatPaise(1.5), /paise/i)
})
