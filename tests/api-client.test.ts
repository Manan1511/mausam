import assert from 'node:assert/strict'
import test from 'node:test'
import { createApiClient, ApiClientError } from '../src/services/apiClient.ts'

test('mutating account and checkout calls obtain a CSRF token and keep cookies same-origin', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const api = createApiClient(async (input, init = {}) => {
    calls.push({ url: String(input), init })
    return String(input) === '/api/auth/csrf'
      ? new Response(JSON.stringify({ csrfToken: 'csrf-token' }), { status: 200 })
      : new Response(JSON.stringify({ ok: true }), { status: 200 })
  })

  await api.request('/api/checkout/quote', { method: 'POST', body: JSON.stringify({}) })
  assert.deepEqual(calls.map((call) => call.url), ['/api/auth/csrf', '/api/checkout/quote'])
  assert.equal(calls[1]?.init.credentials, 'same-origin')
  assert.equal(new Headers(calls[1]?.init.headers).get('x-csrf-token'), 'csrf-token')
})

test('API failures retain their status and never return a preview-shaped success value', async () => {
  const api = createApiClient(async () => new Response(JSON.stringify({ error: 'Checkout unavailable.' }), { status: 503 }))
  await assert.rejects(api.request('/api/checkout/quote'), (error: unknown) =>
    error instanceof ApiClientError && error.status === 503 && error.message === 'Checkout unavailable.',
  )
})
