import assert from 'node:assert/strict'
import test from 'node:test'
import { createCustomerApi } from '../src/services/customerApi.ts'

test('public registration sends credentials only and cannot request an administrative role', async () => {
  const calls: Array<{ path: string; body: unknown }> = []
  const api = createCustomerApi({
    async request<T>(path: string, init?: RequestInit): Promise<T> {
      calls.push({ path, body: init?.body ? JSON.parse(String(init.body)) as unknown : null })
      return { message: 'If the address can be registered, a verification email will be sent.' } as T
    },
  })

  await api.register('buyer@example.com', 'AtelierPassphrase1!')
  assert.deepEqual(calls[0], {
    path: '/api/auth/register',
    body: { email: 'buyer@example.com', password: 'AtelierPassphrase1!' },
  })
})

test('customer account methods use server-scoped address, order, and guest-history endpoints', async () => {
  const paths: string[] = []
  const api = createCustomerApi({
    async request<T>(path: string): Promise<T> {
      paths.push(path)
      return {} as T
    },
  })

  await api.addresses()
  await api.orders()
  await api.guestOrder('opaque-token')
  await api.claimGuestHistory()
  assert.deepEqual(paths, [
    '/api/account/addresses',
    '/api/account/orders',
    '/api/account/orders/guest/opaque-token',
    '/api/account/orders/claim-guest-history',
  ])
})
