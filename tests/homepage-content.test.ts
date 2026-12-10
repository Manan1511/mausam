import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_HOMEPAGE_CONTENT } from '../src/admin/adminTypes.ts'
import { validateHomepageContent } from '../src/services/homepageContentValidation.ts'

test('homepage content accepts native media and product identifiers with local bundled artwork', () => {
  const content = structuredClone(DEFAULT_HOMEPAGE_CONTENT)
  const mediaId = 'a1a1a1a1-1111-4111-8111-111111111111'
  const productId = 'b2b2b2b2-2222-4222-8222-222222222222'
  content.hero.image = { id: mediaId, url: '/images/products/hero-lifestyle.webp', altText: 'Hero' }
  content.featuredProductIds = [productId]
  assert.deepEqual(validateHomepageContent(content), content)
})

test('homepage content rejects legacy Shopify IDs and unsafe image URLs', () => {
  const content = structuredClone(DEFAULT_HOMEPAGE_CONTENT)
  content.featuredProductIds = ['gid://shopify/Product/123']
  assert.throws(() => validateHomepageContent(content), /featured-product/i)

  const withUnsafeImage = structuredClone(DEFAULT_HOMEPAGE_CONTENT)
  withUnsafeImage.hero.image = {
    id: 'a1a1a1a1-1111-4111-8111-111111111111',
    url: 'javascript:alert(1)',
    altText: null,
  }
  assert.throws(() => validateHomepageContent(withUnsafeImage), /unsafe|image url/i)
})
