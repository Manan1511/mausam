import test from 'node:test'
import assert from 'node:assert/strict'
import { listCatalog, listShopPage } from '../server/storefront/service.ts'

test('product handle limits the public catalogue query using a parameter', async () => {
  let statement = ''
  let parameters: unknown[] = []
  const pool = { async execute(sql: string, values: unknown[]) { statement = sql; parameters = values; return [[], undefined] } }
  const result = await listCatalog(pool as never, { handle: 'rose-candle' })
  assert.match(statement, /p\.handle = \?/)
  assert.equal(parameters[0], 'rose-candle')
  assert.deepEqual(result.products, [])
})

test('shop filters are parameterized and category counts cover the complete published catalogue', async () => {
  const statements: Array<{ sql: string; values: unknown[] }> = []
  const pool = { async execute(sql: string, values: unknown[] = []) {
    statements.push({ sql, values })
    if (sql.includes('GROUP BY p.category')) return [[{ category: 'candles', count: '20' }, { category: 'bouquets', count: '3' }], undefined]
    return [[], undefined]
  } }
  const result = await listShopPage(pool as never, { category: 'candles', search: 'rose', sort: 'price-asc', page: 1 })
  assert.equal(result.counts.all, 23)
  assert.equal(result.counts.candles, 20)
  assert.equal(result.hasNextPage, false)
  const select = statements.find((item) => item.sql.includes('SELECT p.id'))
  assert.ok(select)
  assert.match(select.sql, /p\.category = \?/)
  assert.match(select.sql, /POSITION\(LOWER\(\?\)/)
  assert.deepEqual(select.values, ['candles', 'rose', 17, 16])
})

test('shop rejects unsupported filters and excessive page numbers', async () => {
  await assert.rejects(() => listShopPage({} as never, { category: 'unknown', search: '', sort: 'featured', page: 0 }))
  await assert.rejects(() => listShopPage({} as never, { category: 'all', search: '', sort: 'featured', page: 6251 }))
})

test('shop returns one page in query order and reports a next page', async () => {
  const ids = Array.from({ length: 17 }, (_, index) => `product-${index}`)
  const row = (id: string) => ({ id, handle: id, title: id, category: 'candles', subtitle: '', badge: null, description: '', vendor: 'Mausam', status: 'published', media_id: null, image_url: null, image_alt: null, specs_json: '{}', featured: 0, variant_id: `${id}-variant`, variant_title: 'Standard', sku: null, price_paise: 10000, compare_at_paise: null, stock_quantity: 10, options_json: '{}', is_active: 1, reserved_quantity: 0 })
  const pool = { async execute(sql: string) {
    if (sql.includes('GROUP BY p.category')) return [[{ category: 'candles', count: 17 }], undefined]
    if (sql.includes('SELECT p.id FROM products')) return [ids.map((id) => ({ id })), undefined]
    if (sql.includes('FROM product_images')) return [[], undefined]
    return [[...ids.slice(0, 16)].reverse().map(row), undefined]
  } }
  const result = await listShopPage(pool as never, { category: 'all', search: '', sort: 'featured', page: 0 })
  assert.equal(result.hasNextPage, true)
  assert.deepEqual(result.products.map((product) => product.id), ids.slice(0, 16))
})
