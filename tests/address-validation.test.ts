import assert from 'node:assert/strict'
import test from 'node:test'
import { validateAddressInput } from '../server/account/validation.ts'

test('Indian delivery address validation normalizes required fields', () => {
  assert.deepEqual(validateAddressInput({
    recipientName: '  Asha Rao ',
    phone: '+91 98765 43210',
    line1: '12, Rose Lane',
    line2: '',
    city: 'Mumbai',
    state: 'Maharashtra',
    postalCode: '400001',
    countryCode: 'IN',
    isDefault: true,
  }), {
    recipientName: 'Asha Rao',
    phone: '+919876543210',
    line1: '12, Rose Lane',
    line2: '',
    city: 'Mumbai',
    state: 'Maharashtra',
    postalCode: '400001',
    countryCode: 'IN',
    isDefault: true,
  })
})

test('address validation rejects unsupported countries, bad postal codes, and control characters', () => {
  const input = {
    recipientName: 'Asha Rao', phone: '9876543210', line1: '12, Rose Lane', line2: '',
    city: 'Mumbai', state: 'Maharashtra', postalCode: '400001', countryCode: 'IN', isDefault: false,
  }
  assert.throws(() => validateAddressInput({ ...input, countryCode: 'US' }), /India/i)
  assert.throws(() => validateAddressInput({ ...input, postalCode: 'ABCDE1' }), /postal/i)
  assert.throws(() => validateAddressInput({ ...input, line1: '12\nHacked' }), /line/i)
})
