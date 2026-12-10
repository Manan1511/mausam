import assert from 'node:assert/strict'
import test from 'node:test'
import { makePublicStorageUrl, validateStorageObjectKey } from '../server/media/objectStorage.ts'

test('Supabase public URLs encode each path segment while preserving object paths', () => {
  assert.equal(
    makePublicStorageUrl('https://project-ref.supabase.co/', 'mausam-media', 'catalogue/item a/cover.webp'),
    'https://project-ref.supabase.co/storage/v1/object/public/mausam-media/catalogue/item%20a/cover.webp',
  )
})

test('Supabase object keys reject traversal and URL injection', () => {
  for (const key of ['', '/root.webp', '../outside.webp', 'folder/../outside.webp', 'folder\\file.webp', 'a?download=1', 'a#fragment']) {
    assert.throws(() => validateStorageObjectKey(key), /safe relative path|unsafe path segment/i)
  }
})
