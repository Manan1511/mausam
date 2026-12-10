import assert from 'node:assert/strict'
import test from 'node:test'

const shopRoutes = await import('../src/components/productGallery.ts')

test('shop search terms are decoded and trimmed from the shop hash', () => {
  assert.equal(typeof shopRoutes.parseShopSearchHash, 'function')
  assert.equal(shopRoutes.parseShopSearchHash('#shop?search=%20rose%20'), 'rose')
  assert.equal(shopRoutes.parseShopSearchHash('#shop/bouquets?search=rose%20box'), 'rose box')
  assert.equal(shopRoutes.parseShopSearchHash('#shop?search=%E0%A4%A'), '')
})

test('shop search routes preserve category and encode a bounded term', () => {
  assert.equal(typeof shopRoutes.shopSearchHash, 'function')
  assert.equal(shopRoutes.shopSearchHash('bouquets', 'rose box'), '#shop/bouquets?search=rose%20box')
  assert.equal(shopRoutes.shopSearchHash('all', '  candle  '), '#shop?search=candle')
  assert.equal(shopRoutes.shopSearchHash('all', 'x'.repeat(200)).length, 113)
})
