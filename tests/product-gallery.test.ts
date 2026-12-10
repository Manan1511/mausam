import assert from 'node:assert/strict'
import test from 'node:test'
import { validateAdminProductInput } from '../server/admin/productValidation.ts'
import { mergeProductGallery } from '../server/admin/productService.ts'
import { listCatalog } from '../server/storefront/service.ts'
import { contentReferencesMedia, hasMediaReferences } from '../server/admin/mediaReferences.ts'
import { parseStorefrontProduct } from '../src/services/storefrontApi.ts'
import { lockCartImageMedia } from '../server/checkout/service.ts'

const validImageId = '6efc4d89-52d0-4c58-9a5f-02d7d063a871'
const nextImageId = '82e2f9a8-ef67-4ba2-91de-a40f4bb0a7a4'
const galleryItem = (mediaId: string, url: string, altText = '') => ({ mediaId, url, altText })

const validProduct = {
  title: 'Test Product',
  category: 'candles',
  status: 'draft',
  mediaId: null,
  imageUrl: null,
  imageAlt: null,
  variants: [{ title: 'Standard', pricePaise: 10000, compareAtPaise: null, stockQuantity: 0, options: {} }],
}

test('gallery validation distinguishes omission from an explicit empty gallery', () => {
  const omitted = validateAdminProductInput(validProduct)
  assert.equal(Object.hasOwn(omitted, 'images'), false)
  assert.deepEqual(validateAdminProductInput({ ...validProduct, images: [] }).images, [])
})

test('gallery validation preserves order and alt text while enforcing unique valid media IDs and a 40-image limit', () => {
  const images = [
    { mediaId: validImageId, altText: 'First view' },
    { mediaId: nextImageId, altText: 'Detail view' },
  ]
  assert.deepEqual(validateAdminProductInput({ ...validProduct, images }).images, images)
  assert.throws(() => validateAdminProductInput({ ...validProduct, images: [images[0], images[0]] }), /unique/i)
  assert.throws(() => validateAdminProductInput({ ...validProduct, images: [{ mediaId: 'bad', altText: '' }] }), /media ID/i)
  assert.throws(() => validateAdminProductInput({
    ...validProduct,
    images: Array.from({ length: 41 }, (_, index) => ({
      mediaId: `${String(index + 1).padStart(8, '0')}-52d0-4c58-9a5f-02d7d063a871`,
      altText: '',
    })),
  }), /40/)
})

test('legacy cover edits preserve remaining gallery images, move a selected image to cover, or clear all', () => {
  const first = galleryItem(validImageId, '/uploads/first.webp', 'First')
  const second = galleryItem(nextImageId, '/uploads/second.webp', 'Second')
  assert.deepEqual(mergeProductGallery(undefined, [first, second], first), [first, second])
  assert.deepEqual(mergeProductGallery(undefined, [first, second], second), [second, first])
  assert.deepEqual(mergeProductGallery(undefined, [first, second], null), [])
  assert.deepEqual(mergeProductGallery(undefined, [first, second], undefined), [first, second])
})

test('explicit gallery saves order and primary-cover data, including an explicit clear', () => {
  const first = galleryItem(validImageId, '/uploads/first.webp', 'First')
  const second = galleryItem(nextImageId, '/uploads/second.webp', 'Second')
  assert.deepEqual(mergeProductGallery([second, first], [first, second], first), [second, first])
  assert.deepEqual(mergeProductGallery([], [first, second], first), [])
})

test('catalogue batch-loads ordered gallery metadata without multiplying variant rows or price ranges', async () => {
  const productRow = (id: string, variantId: string, price: number, imageUrl: string, mediaId: string) => ({
    id,
    handle: id,
    title: `Product ${id}`,
    category: 'candles' as const,
    subtitle: '',
    badge: null,
    description: '',
    vendor: 'Mausam Artwork',
    status: 'published',
    media_id: mediaId,
    image_url: imageUrl,
    image_alt: 'Cover image',
    specs_json: '{}',
    featured: 0,
    variant_id: variantId,
    variant_title: variantId,
    sku: null,
    price_paise: price,
    compare_at_paise: null,
    stock_quantity: 5,
    options_json: '{}',
    is_active: 1,
    reserved_quantity: 0,
  })
  const productRows = [
    productRow('product-a', 'variant-a1', 69_900, '/uploads/a.webp', validImageId),
    productRow('product-a', 'variant-a2', 99_900, '/uploads/a.webp', validImageId),
    productRow('product-b', 'variant-b1', 20_000, '/uploads/legacy.webp', nextImageId),
  ]
  const imageRows = [
    {
      product_id: 'product-a', media_id: nextImageId, position: 1, alt_text: 'Detail', public_url: '/uploads/b.webp',
      media_alt_text: 'Media detail', media_width: 1200, media_height: 800,
      canonical_url: '/uploads/b.webp', canonical_width: 1200, canonical_height: 800,
      card_url: '/uploads/b-card.webp', card_width: 640, card_height: 427,
      thumbnail_url: '/uploads/b-thumb.webp', thumbnail_width: 160, thumbnail_height: 107,
    },
    {
      product_id: 'product-a', media_id: validImageId, position: 0, alt_text: 'Cover', public_url: '/uploads/a.webp',
      media_alt_text: 'Media cover', media_width: 1600, media_height: 1000,
      canonical_url: '/uploads/a.webp', canonical_width: 1600, canonical_height: 1000,
      card_url: '/uploads/a-card.webp', card_width: 640, card_height: 400,
      thumbnail_url: '/uploads/a-thumb.webp', thumbnail_width: 160, thumbnail_height: 100,
    },
  ]
  const queries: string[] = []
  const fakePool = {
    execute: async (sql: string) => {
      queries.push(sql)
      if (sql.includes('SELECT p.id FROM products')) return [[{ id: 'product-a' }, { id: 'product-b' }], []]
      if (sql.includes('FROM product_images')) return [imageRows, []]
      return [productRows, []]
    },
  }

  const result = await listCatalog(fakePool as never)
  assert.equal(result.products[0]?.variants.length, 2)
  assert.deepEqual(result.products[0]?.priceRange, {
    min: { amount: '699.00', currencyCode: 'INR' },
    max: { amount: '999.00', currencyCode: 'INR' },
  })
  assert.deepEqual(result.products[0]?.images.map((image) => image.position), [0, 1])
  assert.equal(result.products[0]?.image?.id, validImageId)
  assert.equal(result.products[0]?.images[0]?.srcSet, '/uploads/a-thumb.webp 160w, /uploads/a-card.webp 640w, /uploads/a.webp 1600w')
  assert.equal(result.products[1]?.images.length, 1)
  assert.equal(result.products[1]?.images[0]?.url, '/uploads/legacy.webp')
  assert.equal(queries.filter((sql) => sql.includes('FROM product_images')).length, 1)
  const variantQuery = queries.find((sql) => sql.includes('v.id AS variant_id'))
  assert.ok(variantQuery)
  assert.equal(variantQuery.includes('product_images'), false)
  assert.match(queries.find((sql) => sql.includes('SELECT p.id FROM products')) ?? '', /p\.status = 'published'/)
})

test('admin catalog keeps draft status so unpublished featured products can be identified', async () => {
  const productRow = {
    id: 'draft-product',
    handle: 'draft-product',
    title: 'Draft Product',
    category: 'candles',
    subtitle: '',
    badge: null,
    description: '',
    vendor: 'Mausam Artwork',
    status: 'draft',
    media_id: null,
    image_url: null,
    image_alt: null,
    specs_json: '{}',
    featured: 1,
    variant_id: 'draft-variant',
    variant_title: 'Standard',
    sku: null,
    price_paise: 10000,
    compare_at_paise: null,
    stock_quantity: 0,
    options_json: '{}',
    is_active: 1,
    reserved_quantity: 0,
  }
  const fakePool = {
    async execute(sql: string) {
      if (sql.includes('SELECT p.id FROM products')) {
        return sql.includes("p.status = 'published'") ? [[], []] : [[{ id: 'draft-product' }], []]
      }
      if (sql.includes('FROM product_images')) return [[], []]
      return [[productRow], []]
    },
  }

  const publicCatalog = await listCatalog(fakePool as never)
  assert.equal(publicCatalog.products.length, 0)

  const result = await listCatalog(fakePool as never, { admin: true })
  assert.equal(result.products[0]?.status, 'draft')
  assert.equal(result.products[0]?.availableForSale, false)
})

test('media reference scanning protects content IDs and derivative URLs and fails closed on invalid content JSON', () => {
  assert.equal(contentReferencesMedia([{ payload_json: JSON.stringify({ hero: { image: { id: validImageId } } }) }], validImageId, []), true)
  assert.equal(contentReferencesMedia([{ payload_json: JSON.stringify({ gallery: ['/uploads/card.webp'] }) }], validImageId, ['/uploads/card.webp']), true)
  assert.equal(contentReferencesMedia([{ payload_json: '{' }], validImageId, []), true)
  assert.equal(contentReferencesMedia([{ payload_json: JSON.stringify({ text: 'unrelated' }) }], validImageId, ['/uploads/card.webp']), false)
  for (const reference of ['productReferences', 'galleryReferences', 'orderItemReferences'] as const) {
    assert.equal(hasMediaReferences({
      mediaId: validImageId,
      publicUrls: [],
      productReferences: reference === 'productReferences',
      galleryReferences: reference === 'galleryReferences',
      orderItemReferences: reference === 'orderItemReferences',
      contentRecords: [],
    }), true)
  }
})

test('client accepts all native catalog categories and rejects invalid gallery order or category values', () => {
  const product = {
    id: 'catalogue-product',
    handle: 'catalogue-product',
    title: 'Catalogue Product',
    category: 'home-decor',
    image: { id: validImageId, url: '/uploads/cover.webp', altText: 'Cover' },
    images: [{
      id: validImageId,
      url: '/uploads/cover.webp',
      altText: 'Cover',
      width: 1200,
      height: 800,
      srcSet: '/uploads/cover-card.webp 640w, /uploads/cover.webp 1200w',
      position: 0,
    }],
  }
  assert.equal(parseStorefrontProduct(product).category, 'home-decor')
  assert.throws(() => parseStorefrontProduct({ ...product, category: 'homeware' }), /catalog/i)
  assert.throws(() => parseStorefrontProduct({ ...product, images: [{ ...product.images[0], position: 1 }] }), /order/i)
})

test('checkout locks every referenced cover media row before creating order image snapshots', async () => {
  const statements: string[] = []
  const connection = {
    execute: async (sql: string) => {
      statements.push(sql)
      if (sql.includes('SELECT DISTINCT p.media_id')) return [[
        { media_id: validImageId, image_url: '/uploads/cover.webp' },
      ], []]
      return [[{ id: validImageId, public_url: '/uploads/cover.webp' }], []]
    },
  }
  await lockCartImageMedia(connection as never, 'cart-1')
  assert.equal(statements.length, 2)
  assert.match(statements[1] ?? '', /FROM media WHERE id IN .*FOR UPDATE/s)
  await assert.rejects(lockCartImageMedia({
    execute: async (sql: string) => sql.includes('SELECT DISTINCT p.media_id')
      ? [[{ media_id: validImageId, image_url: '/uploads/cover.webp' }], []]
      : [[], []],
  } as never, 'cart-1'), /image changed/i)
})
