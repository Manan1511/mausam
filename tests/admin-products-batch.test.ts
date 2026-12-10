import test from 'node:test'
import assert from 'node:assert/strict'
import { listAdminProducts } from '../server/admin/productService.ts'

test('admin product list batches variants and images for the whole page', async () => {
  const queries: string[] = []
  const product = (id: string) => ({ id, handle: id, title: id, category: 'candles', subtitle: '', badge: null, description: '', vendor: 'Mausam', status: 'draft', media_id: null, image_url: null, image_alt: null, specs_json: '{}', featured: 0 })
  const variant = (productId: string) => ({ product_id: productId, id: `${productId}-v`, title: 'Standard', sku: null, price_paise: 10000, compare_at_paise: null, stock_quantity: 10, reserved_quantity: 2, is_active: 1, options_json: '{}' })
  const pool = { async execute(sql: string) {
    queries.push(sql)
    if (sql.includes('SELECT id FROM products')) return [[{ id: 'b' }, { id: 'a' }], undefined]
    if (sql.includes('SELECT * FROM products')) return [[product('a'), product('b')], undefined]
    if (sql.includes('FROM product_variants')) return [[variant('a'), variant('b')], undefined]
    if (sql.includes('FROM product_images')) return [[], undefined]
    throw new Error('Unexpected query')
  } }
  const result = await listAdminProducts(pool as never)
  assert.equal(queries.length, 4)
  assert.deepEqual(result.products.map((item) => item.id), ['b', 'a'])
  assert.deepEqual(result.products.map((item) => item.variants[0]?.reservedQuantity), [2, 2])
})
