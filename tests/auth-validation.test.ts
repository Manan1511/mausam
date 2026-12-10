import assert from 'node:assert/strict'
import test from 'node:test'
import { canAccessOwnResource } from '../server/auth/authorization.ts'
import { isAllowedOrigin } from '../server/auth/origin.ts'
import { advanceFailureWindow, isRateLimited } from '../server/auth/rateLimit.ts'
import { parseRegistrationInput, validatePassword } from '../server/auth/validation.ts'

test('public customer registration accepts no caller-selected role or admin fields', () => {
  assert.deepEqual(parseRegistrationInput({
    email: '  Buyer@Example.com ',
    password: 'AtelierPassphrase1!',
    role: 'admin',
    isAdmin: true,
  }), { email: 'buyer@example.com', password: 'AtelierPassphrase1!' })
  assert.throws(() => parseRegistrationInput({ email: 'not-an-email', password: 'AtelierPassphrase1!' }), /email/i)
  assert.throws(() => parseRegistrationInput({ email: 'a@example.com', password: 'short' }), /password/i)
})

test('password validation rejects short and excessive inputs', () => {
  assert.equal(validatePassword('AtelierPassphrase1!'), 'AtelierPassphrase1!')
  assert.throws(() => validatePassword('short'), /password/i)
  assert.throws(() => validatePassword('x'.repeat(1025)), /password/i)
})

test('browser mutations require the exact configured origin', () => {
  assert.equal(isAllowedOrigin('https://shop.example', 'https://shop.example'), true)
  assert.equal(isAllowedOrigin('https://shop.example.evil.test', 'https://shop.example'), false)
  assert.equal(isAllowedOrigin('null', 'https://shop.example'), false)
  assert.equal(isAllowedOrigin(undefined, 'https://shop.example'), false)
})

test('failed authentication throttling uses a rolling fixed window and expires lockouts', () => {
  const policy = { maxAttempts: 3, windowMs: 60_000, blockMs: 30_000 }
  let state = advanceFailureWindow(null, 10_000, policy)
  assert.deepEqual(state, { windowStartedAt: 10_000, attempts: 1, blockedUntil: null })
  state = advanceFailureWindow(state, 20_000, policy)
  state = advanceFailureWindow(state, 30_000, policy)
  assert.equal(isRateLimited(state, 30_000), true)
  assert.equal(isRateLimited(state, 59_999), true)
  assert.equal(isRateLimited(state, 60_000), false)
  assert.deepEqual(advanceFailureWindow(state, 80_001, policy), {
    windowStartedAt: 80_001, attempts: 1, blockedUntil: null,
  })
})

test('account and address ownership checks deny another customer by default', () => {
  assert.equal(canAccessOwnResource('customer-1', 'customer-1'), true)
  assert.equal(canAccessOwnResource('customer-1', 'customer-2'), false)
  assert.equal(canAccessOwnResource(null, 'customer-1'), false)
})
