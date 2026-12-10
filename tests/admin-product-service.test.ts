import assert from 'node:assert/strict'
import test from 'node:test'
import type { Pool } from '../server/db/pool.ts'
import { updateProduct } from '../server/admin/productService.ts'

test('product updates bind publication state numerically for PostgreSQL case expressions', async () => {
  const productId = 'f634cda1-5f45-4c1e-a261-1e0f13c2aa11'
  const variantId = 'a7a0661c-00dd-4f6a-b7e0-288f74d5dc26'
  const statements: Array<{ sql: string; values: unknown[] }> = []
  const connection = {
    beginTransaction: async () => undefined,
    commit: async () => undefined,
    rollback: async () => undefined,
    release: () => undefined,
    execute: async (sql: string, values: unknown[] = []) => {
      statements.push({ sql, values })
      if (sql.startsWith('SELECT * FROM products')) {
        return [[{
          id: productId,
          handle: 'lotus-blossom-urli-candle',
          title: 'Lotus Blossom Urli Candle',
          category: 'candles',
          subtitle: '',
          badge: null,
          description: 'A test product description.',
          vendor: 'Mausam Artwork',
          status: 'draft',
          media_id: null,
          image_url: null,
          image_alt: null,
          specs_json: '{}',
          featured: 0,
          published_at: null,
        }], []]
      }
      if (sql.includes('FROM product_variants v')) {
        return [[{
          id: variantId,
          title: 'Set of 2',
          sku: 'lotus-urli-set-2',
          price_paise: 320000,
          compare_at_paise: null,
          stock_quantity: 0,
          is_active: 1,
          options_json: '{}',
          reserved_quantity: 0,
        }], []]
      }
      if (sql.startsWith('SELECT COALESCE(SUM(quantity)')) return [[{ quantity: 0 }], []]
      return [[], []]
    },
  }
  const pool = { getConnection: async () => connection } as unknown as Pool

  await updateProduct(pool, 'c61a9d4a-586c-42b4-9ba7-739c6aa69db9', productId, {
    handle: 'lotus-blossom-urli-candle',
    title: 'Lotus Blossom Urli Candle',
    category: 'candles',
    description: 'A test product description.',
    status: 'draft',
    featured: false,
    variants: [{
      id: variantId,
      title: 'Set of 2',
      sku: 'lotus-urli-set-2',
      pricePaise: 320000,
      compareAtPaise: null,
      stockQuantity: 0,
      options: {},
      isActive: true,
    }],
  })

  const update = statements.find(({ sql }) => sql.startsWith('UPDATE products SET'))
  assert.ok(update, 'product update statement should run')
  assert.match(update.sql, /published_at = CASE WHEN \? = 1 THEN/)
  assert.equal(update.values[13], 0, 'draft status should bind as numeric false')
})
