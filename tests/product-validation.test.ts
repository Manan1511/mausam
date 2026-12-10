import assert from 'node:assert/strict'
import test from 'node:test'
import { validateAdminProductInput } from '../server/admin/productValidation.ts'

const validProduct = {
  title: 'Rose & Amber Candle',
  category: 'candles',
  subtitle: 'A warm floral blend',
  badge: 'Hand poured',
  description: 'A carefully crafted candle.',
  vendor: 'Mausam Artwork',
  status: 'draft',
  mediaId: null,
  imageUrl: '/images/products/hero-lifestyle.webp',
  imageAlt: 'Candle on a bedside table',
  featured: false,
  specs: { burnTime: '40 hours', material: 'Soy wax', scentNotes: 'Rose and amber' },
  variants: [{ title: 'Standard', sku: 'rose-amber-standard', pricePaise: 129900, compareAtPaise: null, stockQuantity: 4, options: {}, isActive: true }],
}

test('product input normalizes handles and validates native variant pricing and stock', () => {
  const product = validateAdminProductInput(validProduct)
  assert.equal(product.handle, 'rose-amber-candle')
  assert.equal(product.variants[0]?.pricePaise, 129900)
  assert.equal(product.variants[0]?.stockQuantity, 4)
})

test('product input rejects invalid money, stock, duplicate SKUs, and unsafe handles', () => {
  assert.throws(() => validateAdminProductInput({ ...validProduct, variants: [{ ...validProduct.variants[0], pricePaise: 1.5 }] }), /price/i)
  assert.throws(() => validateAdminProductInput({ ...validProduct, variants: [{ ...validProduct.variants[0], stockQuantity: -1 }] }), /stock/i)
  assert.throws(() => validateAdminProductInput({ ...validProduct, handle: '../admin' }), /handle/i)
  assert.throws(() => validateAdminProductInput({
    ...validProduct,
    variants: [validProduct.variants[0], { ...validProduct.variants[0], title: 'Large' }],
  }), /SKU/i)
})

test('product input accepts the expanded native category set and rejects unknown categories', () => {
  assert.equal(validateAdminProductInput({ ...validProduct, category: 'diffusers' }).category, 'diffusers')
  assert.equal(validateAdminProductInput({ ...validProduct, category: 'home-decor' }).category, 'home-decor')
  assert.throws(() => validateAdminProductInput({ ...validProduct, category: 'uncategorized' }), /category/i)
})

test('draft products can stay selected for the homepage featured row', () => {
  const product = validateAdminProductInput({ ...validProduct, featured: true })
  assert.equal(product.status, 'draft')
  assert.equal(product.featured, true)
})
