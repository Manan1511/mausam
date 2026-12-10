import assert from 'node:assert/strict'
import test from 'node:test'
import { AdminApiError, parseManagedProduct } from '../src/admin/adminApi.ts'
import {
  addProductGalleryImage,
  chooseProductGalleryCover,
  moveProductGalleryImage,
  removeProductGalleryImage,
  updateProductGalleryAltText,
} from '../src/admin/productGalleryDraft.ts'
import type { AdminProductDetails } from '../src/admin/adminTypes.ts'
import type { StorefrontMedia } from '../src/types/commerce.ts'

const media = (letter: string): StorefrontMedia => ({
  id: `00000000-0000-4000-8000-00000000000${letter}`,
  url: `/uploads/${letter}.webp`,
  altText: `${letter} image`,
})

function product(overrides: Partial<AdminProductDetails> = {}): AdminProductDetails {
  return {
    id: '10000000-0000-4000-8000-000000000001',
    handle: 'test-product',
    title: 'Test product',
    category: 'diffusers',
    subtitle: '',
    badge: null,
    description: '',
    vendor: 'Mausam Artwork',
    status: 'draft',
    mediaId: media('1').id,
    imageUrl: media('1').url,
    imageAlt: media('1').altText,
    images: [{ mediaId: media('1').id, url: media('1').url, altText: media('1').altText, width: 640, height: 800, position: 0 }],
    specs: {},
    featured: false,
    variants: [{
      id: '20000000-0000-4000-8000-000000000001', title: 'Standard', sku: null,
      pricePaise: 250000, compareAtPaise: null, stockQuantity: 0, reservedQuantity: 0,
      isActive: true, options: {},
    }],
    ...overrides,
  }
}

test('admin product parser accepts all native categories and the ordered gallery with cover alignment', () => {
  for (const category of ['candles', 'bouquets', 'diffusers', 'home-decor'] as const) {
    const parsed = parseManagedProduct(product({ category }))
    assert.equal(parsed.category, category)
    assert.equal(parsed.images[0]?.mediaId, parsed.mediaId)
    assert.equal(parsed.images[0]?.position, 0)
  }
})

test('admin product parser accepts canonical Supabase public Storage URLs for product images', () => {
  const url = 'https://project-ref.supabase.co/storage/v1/object/public/mausam-media/catalogue/test/cover.webp'
  const parsed = parseManagedProduct(product({
    imageUrl: url,
    images: [{ mediaId: media('1').id, url, altText: 'Supabase cover', width: 640, height: 800, position: 0 }],
  }))
  assert.equal(parsed.imageUrl, url)
  assert.equal(parsed.images[0]?.url, url)
})

test('admin product parser rejects unsupported categories and malformed or out-of-order gallery metadata', () => {
  for (const invalid of [
    product({ category: 'other' as AdminProductDetails['category'] }),
    product({ images: [{ mediaId: media('2').id, url: media('2').url, altText: media('2').altText, width: 640, height: 800, position: 0 }] }),
    product({ images: [{ mediaId: media('1').id, url: media('1').url, altText: media('1').altText, width: 640, height: 800, position: 1 }] }),
    product({ images: [{ mediaId: media('1').id, url: 'https://untrusted.example/a.webp', altText: media('1').altText, width: 640, height: 800, position: 0 }] }),
    product({
      imageUrl: 'https://project-ref.supabase.co/storage/v1/object/sign/mausam-media/private.webp?token=unsafe',
      images: [{ mediaId: media('1').id, url: 'https://project-ref.supabase.co/storage/v1/object/sign/mausam-media/private.webp?token=unsafe', altText: media('1').altText, width: 640, height: 800, position: 0 }],
    }),
    product({
      imageUrl: 'https://project-ref.supabase.co/storage/v1/object/public/mausam-media/%2e%2e/private.webp',
      images: [{ mediaId: media('1').id, url: 'https://project-ref.supabase.co/storage/v1/object/public/mausam-media/%2e%2e/private.webp', altText: media('1').altText, width: 640, height: 800, position: 0 }],
    }),
    product({ images: [], mediaId: null, imageUrl: '/uploads/1.webp' }),
    product({ images: Array.from({ length: 41 }, (_, index) => ({
      ...media(String(index % 10)), width: 640, height: 800, position: index,
    })) }),
  ]) {
    assert.throws(() => parseManagedProduct(invalid), AdminApiError)
  }
})

test('gallery draft operations reorder, select cover, remove, and edit alt text without mutating input', () => {
  const original = [media('1'), media('2'), media('3')]
  assert.deepEqual(moveProductGalleryImage(original, 0, 2), [original[1], original[2], original[0]])
  assert.deepEqual(chooseProductGalleryCover(original, original[2].id), [original[2], original[0], original[1]])
  assert.deepEqual(removeProductGalleryImage(original, original[1].id), [original[0], original[2]])
  assert.deepEqual(updateProductGalleryAltText(original, original[0].id, 'New description')[0], {
    ...original[0], altText: 'New description',
  })
  assert.equal(original[0].altText, '1 image')
})

test('gallery draft supports an empty gallery, avoids duplicate images, and enforces the 40-image cap', () => {
  assert.deepEqual(removeProductGalleryImage([media('1')], media('1').id), [])
  assert.deepEqual(addProductGalleryImage([media('1')], media('1')), [media('1')])
  const full = Array.from({ length: 40 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    url: `/uploads/${index}.webp`,
    altText: null,
  }))
  assert.throws(() => addProductGalleryImage(full, { id: '30000000-0000-4000-8000-000000000001', url: '/uploads/extra.webp', altText: null }), /40/)
})
