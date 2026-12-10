import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getProductGallery,
  parseShopCategoryHash,
  responsiveImageAttributes,
  shopCategoryHash,
  stepProductGalleryIndex,
} from '../src/components/productGallery.ts'
import type { StorefrontImage } from '../src/types/commerce.ts'

const first: StorefrontImage = {
  id: 'media-one', url: '/uploads/canonical.webp', altText: 'First view', width: 1600, height: 2000,
  srcSet: '/uploads/thumb.webp 160w, /uploads/card.webp 640w, /uploads/canonical.webp 1600w', position: 0,
  thumbnailUrl: '/uploads/thumb.webp',
}

test('shop category hashes preserve existing links and support both new categories', () => {
  for (const category of ['all', 'candles', 'bouquets', 'diffusers', 'home-decor'] as const) {
    assert.equal(parseShopCategoryHash(shopCategoryHash(category)), category)
  }
  assert.equal(parseShopCategoryHash('#shop'), 'all')
  assert.equal(parseShopCategoryHash('#shop/unknown'), 'all')
  assert.equal(parseShopCategoryHash('#shop/diffusers/extra'), 'all')
  assert.equal(parseShopCategoryHash('#elsewhere'), 'all')
})

test('responsive image attributes keep real width descriptors and reserve known dimensions', () => {
  assert.deepEqual(responsiveImageAttributes(first, '(max-width: 640px) 100vw, 50vw'), {
    src: first.url,
    srcSet: first.srcSet,
    sizes: '(max-width: 640px) 100vw, 50vw',
    width: 1600,
    height: 2000,
  })
  assert.deepEqual(responsiveImageAttributes({ ...first, srcSet: '', width: null, height: null }, '100vw'), {
    src: first.url,
  })
})

test('gallery supports one image and legacy cover fallback, and omits a dialog for missing images', () => {
  assert.deepEqual(getProductGallery([first], null), [first])
  assert.deepEqual(getProductGallery([], { url: '/images/legacy.webp', altText: 'Legacy' }), [{
    id: 'legacy:/images/legacy.webp', url: '/images/legacy.webp', altText: 'Legacy', width: null,
    height: null, srcSet: '', position: 0,
  }])
  assert.deepEqual(getProductGallery([], null), [])
})

test('gallery previous and next navigation wraps and remains on the only image', () => {
  assert.equal(stepProductGalleryIndex(0, 3, 'previous'), 2)
  assert.equal(stepProductGalleryIndex(2, 3, 'next'), 0)
  assert.equal(stepProductGalleryIndex(0, 1, 'next'), 0)
  assert.equal(stepProductGalleryIndex(-1, 3, 'next'), 0)
})
