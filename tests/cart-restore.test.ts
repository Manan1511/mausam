import assert from 'node:assert/strict'
import test from 'node:test'
import { restoreServerCart } from '../src/services/cartRestore.ts'

test('a cart bootstrap error is returned locally instead of rejecting storefront startup', async () => {
  const operations: unknown[] = []
  const failure = new Error('The cart service is unavailable.')
  const result = await restoreServerCart(async (operation) => {
    operations.push(operation)
    throw failure
  }, 'converted-cart')

  assert.deepEqual(operations, [{ action: 'read', cartId: 'converted-cart' }])
  assert.equal(result.cart, null)
  assert.equal(result.error, failure)
})
