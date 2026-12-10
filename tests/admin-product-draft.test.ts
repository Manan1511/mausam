import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatPaiseInput, formatVariantOptions, parsePaiseInput, parseVariantOptions } from '../src/admin/productDraft.ts'

test('admin product price fields round-trip INR paise without floating point drift', () => {
  assert.equal(parsePaiseInput('1'), 100)
  assert.equal(parsePaiseInput('1299.50'), 129950)
  assert.equal(formatPaiseInput(129950), '1299.50')
  assert.equal(parsePaiseInput(''), null)
})

test('variant option editor round-trips named choices and rejects malformed duplicates', () => {
  const options = { Size: 'Medium', Scent: 'Rose' }
  assert.equal(parseVariantOptions(formatVariantOptions(options)).Scent, 'Rose')
  assert.throws(() => parseVariantOptions('Size=small; Size=large'), /duplicate/i)
  assert.throws(() => parseVariantOptions('missing separator'), /option/i)
})

test('admin product price fields reject malformed, negative, and sub-paise values', () => {
  assert.throws(() => parsePaiseInput('-1'), /price/i)
  assert.throws(() => parsePaiseInput('1.005'), /price/i)
  assert.throws(() => parsePaiseInput('1,200'), /price/i)
})
