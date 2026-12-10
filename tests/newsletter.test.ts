import assert from 'node:assert/strict'
import test from 'node:test'
import { hashNewsletterToken, normalizeNewsletterEmail, createNewsletterToken } from '../server/newsletter/service.ts'

test('newsletter email is normalized and strictly validated', () => {
  assert.equal(normalizeNewsletterEmail('  Atelier@Example.COM '), 'atelier@example.com')
  assert.throws(() => normalizeNewsletterEmail('bad email'))
  assert.throws(() => normalizeNewsletterEmail('x'.repeat(321) + '@example.com'))
  assert.throws(() => normalizeNewsletterEmail('atelier@example.com\nBcc:buyer@example.com'))
})

test('newsletter unsubscribe tokens are opaque, URL-safe, and stored only as a digest', () => {
  const token = createNewsletterToken()
  assert.match(token, /^[A-Za-z\d_-]{40,}$/)
  assert.match(hashNewsletterToken(token), /^[a-f\d]{64}$/)
  assert.notEqual(hashNewsletterToken(token), token)
})
