import assert from 'node:assert/strict'
import test from 'node:test'
import { createNewsletterApi } from '../src/services/newsletterApi.ts'

test('newsletter opt-in sends only the email supplied by the visitor', async () => {
  const calls: Array<{ path: string; body: unknown }> = []
  const api = createNewsletterApi({
    async request<T>(path: string, init?: RequestInit): Promise<T> {
      calls.push({ path, body: init?.body ? JSON.parse(String(init.body)) as unknown : null })
      return { message: 'You’re on the list.' } as T
    },
  })
  await api.subscribe('atelier@example.com')
  assert.deepEqual(calls[0], { path: '/api/newsletter/subscribe', body: { email: 'atelier@example.com' } })
})

test('unsubscribe requires the single-use token from the newsletter email', async () => {
  const calls: Array<{ path: string; body: unknown }> = []
  const api = createNewsletterApi({
    async request<T>(path: string, init?: RequestInit): Promise<T> {
      calls.push({ path, body: init?.body ? JSON.parse(String(init.body)) as unknown : null })
      return { message: 'You have been unsubscribed.' } as T
    },
  })
  await api.unsubscribe('opaque-token')
  assert.deepEqual(calls[0], { path: '/api/newsletter/unsubscribe', body: { token: 'opaque-token' } })
})
