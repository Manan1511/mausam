import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adminApi } from '../src/admin/adminApi.ts'

test('media uploads send image bytes as octet-stream after obtaining a CSRF token', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init })
    if (String(input) === '/api/auth/csrf') {
      return Response.json({ csrfToken: 'csrf-for-upload' })
    }
    return Response.json({
      file: {
        id: 'e5c324dd-f90c-4a02-8a1b-0f8312b873aa',
        url: '/uploads/e5c324dd-f90c-4a02-8a1b-0f8312b873aa.webp',
        altText: 'Soft light',
        fileStatus: 'READY',
        isBundled: false,
      },
    }, { status: 201 })
  }

  try {
    const file = new File([new Uint8Array([1, 2, 3])], 'art.jpg', { type: 'image/jpeg' })
    await adminApi.uploadFile(file, 'Soft light')
    assert.equal(calls.length, 2)
    assert.equal(calls[1]?.url, '/api/admin/files?altText=Soft+light')
    const headers = new Headers(calls[1]?.init?.headers)
    assert.equal(headers.get('content-type'), 'application/octet-stream')
    assert.equal(headers.get('x-csrf-token'), 'csrf-for-upload')
    assert.equal(calls[1]?.init?.body, file)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('admin orders serialize combined search, filters, sort, and cursor with CSRF mutations', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    calls.push({ url, init })
    if (url === '/api/auth/csrf') return Response.json({ csrfToken: 'csrf-orders' })
    if (url === '/api/admin/orders' || url.startsWith('/api/admin/orders?')) {
      return Response.json({ orders: [], pageInfo: { hasNextPage: false, endCursor: null } })
    }
    return new Response(null, { status: 204 })
  }
  try {
    await adminApi.getOrders('NTA', {
      search: ' MA #123 / A ', fulfillment: 'shipped', payment: 'paid', refund: 'none', sort: 'total_high',
    })
    await adminApi.updateOrderFulfillment('order-id', { action: 'delivered' })
    const listUrl = calls.find((call) => call.url.startsWith('/api/admin/orders'))?.url
    assert.ok(listUrl)
    const query = new URL(listUrl, 'http://localhost').searchParams
    assert.equal(query.get('after'), 'NTA')
    assert.equal(query.get('search'), 'MA #123 / A')
    assert.equal(query.get('fulfillment'), 'shipped')
    assert.equal(query.get('payment'), 'paid')
    assert.equal(query.get('refund'), 'none')
    assert.equal(query.get('sort'), 'total_high')
    const mutation = calls.find((call) => call.url === '/api/admin/orders/order-id/fulfillment')
    assert.equal(mutation?.init?.method, 'PUT')
    assert.ok(new Headers(mutation?.init?.headers).get('x-csrf-token'))
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('admin order list omits default filters and newest sorting', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input) => {
    assert.equal(String(input), '/api/admin/orders')
    return Response.json({ orders: [], pageInfo: { hasNextPage: false, endCursor: null } })
  }
  try {
    await adminApi.getOrders(null, {
      search: '', fulfillment: 'all', payment: 'all', refund: 'all', sort: 'newest',
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('admin product choices preserve visibility so draft featured items can be labeled', async () => {
  const originalFetch = globalThis.fetch
  const id = 'b2b2b2b2-2222-4222-8222-222222222222'
  globalThis.fetch = async (input) => {
    assert.equal(String(input), '/api/admin/products')
    return Response.json({
      products: [{ id, handle: 'atelier-candle', title: 'Atelier Candle', image: null, status: 'draft' }],
      pageInfo: { hasNextPage: false, endCursor: null },
    })
  }
  try {
    const result = await adminApi.getProducts()
    assert.deepEqual(result.products, [{
      id, handle: 'atelier-candle', title: 'Atelier Candle', image: null, status: 'draft',
    }])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('admin media picker accepts canonical public Supabase Storage image URLs', async () => {
  const originalFetch = globalThis.fetch
  const url = 'https://project-ref.supabase.co/storage/v1/object/public/mausam-media/catalogue/product-webp-v1/item/cover.webp'
  globalThis.fetch = async (input) => {
    assert.equal(String(input), '/api/admin/files')
    return Response.json({
      files: [{
        id: 'c3c3c3c3-3333-4333-8333-333333333333',
        altText: 'Candle cover',
        url,
        fileStatus: 'READY',
        isBundled: false,
      }],
      pageInfo: { hasNextPage: false, endCursor: null },
    })
  }
  try {
    const result = await adminApi.getFiles()
    assert.equal(result.files[0]?.url, url)
    assert.equal(result.files[0]?.altText, 'Candle cover')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('catalogue source uploads use the exact relative path, binary body, and admin CSRF token', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    calls.push({ url, init })
    if (url === '/api/auth/csrf') return Response.json({ csrfToken: 'catalogue-csrf' })
    return Response.json({ uploaded: true, relativePath: 'Bouquet/cover photo.jpeg' })
  }
  try {
    const file = new File([new Uint8Array([4, 5, 6])], 'cover photo.jpeg', { type: 'image/jpeg' })
    await adminApi.uploadCatalogueSource('Bouquet/cover photo.jpeg', file)
    const mutation = calls.find((call) => call.url.startsWith('/api/admin/catalogue-import/source?'))
    assert.equal(mutation?.url, '/api/admin/catalogue-import/source?path=Bouquet%2Fcover+photo.jpeg')
    const headers = new Headers(mutation?.init?.headers)
    assert.equal(mutation?.init?.method, 'PUT')
    assert.equal(headers.get('content-type'), 'application/octet-stream')
    assert.ok(headers.get('x-csrf-token'))
    assert.equal(mutation?.init?.body, file)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('catalogue status validates the server target and resumable product checkpoints', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input) => {
    assert.equal(String(input), '/api/admin/catalogue-import')
    return Response.json({
      disabled: false,
      started: true,
      mode: 'preview',
      databaseName: 'u123_products',
      targetFingerprint: 'a'.repeat(64),
      totalProducts: 1,
      totalVariants: 2,
      totalImages: 1,
      stagedImagePaths: ['Candle/cover.jpeg'],
      dryRunSourceKeys: ['candle'],
      appliedSourceKeys: [],
      sourceCleaned: false,
      products: [{ sourceKey: 'candle', title: 'Candle', variantCount: 2, imagePaths: ['Candle/cover.jpeg'] }],
      images: [{ relativePath: 'Candle/cover.jpeg' }],
    })
  }
  try {
    const info = await adminApi.getCatalogueImport()
    assert.equal(info.databaseName, 'u123_products')
    assert.deepEqual(info.dryRunSourceKeys, ['candle'])
    assert.equal(info.products[0]?.title, 'Candle')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('catalogue status accepts an authenticated live-mode disabled state', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input) => {
    assert.equal(String(input), '/api/admin/catalogue-import')
    return Response.json({
      disabled: true,
      mode: 'live',
      reason: 'The initial catalogue importer is for setup and is disabled on the live store. Manage products below.',
    })
  }
  try {
    assert.deepEqual(await adminApi.getCatalogueImport(), {
      disabled: true,
      mode: 'live',
      reason: 'The initial catalogue importer is for setup and is disabled on the live store. Manage products below.',
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})
