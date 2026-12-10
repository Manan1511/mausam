import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveServerProxyTarget } from '../vite.config.ts'

test('the Vite API proxy follows the server PORT loaded from local environment settings', () => {
  assert.equal(resolveServerProxyTarget({ PORT: undefined }), 'http://127.0.0.1:3000')
  assert.equal(resolveServerProxyTarget({ PORT: '3100' }), 'http://127.0.0.1:3100')
})

test('the local Vite API proxy rejects invalid server ports instead of silently targeting another process', () => {
  assert.throws(() => resolveServerProxyTarget({ PORT: '0' }), /PORT must be an integer/)
})
