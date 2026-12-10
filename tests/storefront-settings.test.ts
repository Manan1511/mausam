import assert from 'node:assert/strict'
import { test } from 'node:test'
import { StorefrontApiError, storefrontApi } from '../src/services/storefrontApi.ts'

test('storefront reads merchant-managed public contact and policy settings', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input) => {
    assert.equal(String(input), '/api/storefront/settings')
    return Response.json({ settings: {
      contact: { email: 'care@example.com', phone: '+919876543210', whatsapp: 'https://wa.me/919876543210' },
      policies: { shipping: 'Dispatch in 3 days.', returns: 'Contact us.', privacy: 'We protect your data.', terms: 'Terms apply.' },
    } })
  }
  try {
    assert.deepEqual(await storefrontApi.getPublicSettings(), {
      contact: { email: 'care@example.com', phone: '+919876543210', whatsapp: 'https://wa.me/919876543210' },
      policies: { shipping: 'Dispatch in 3 days.', returns: 'Contact us.', privacy: 'We protect your data.', terms: 'Terms apply.' },
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('storefront settings errors do not silently fall back to preview values', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => Response.json({ error: 'Store settings are not configured.' }, { status: 503 })
  try {
    await assert.rejects(storefrontApi.getPublicSettings(), (error: unknown) => error instanceof StorefrontApiError && error.status === 503)
  } finally {
    globalThis.fetch = originalFetch
  }
})
