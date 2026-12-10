import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, symlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { deleteStoredUpload, productImageDerivativeKey, writeImmutableUpload } from '../server/catalogue/imageStorage.ts'

test('immutable upload creates nested files, reuses identical bytes, and refuses conflicting bytes', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mausam-upload-'))
  const contents = Buffer.from('optimized webp bytes')
  try {
    await writeImmutableUpload(root, 'products/a1/card.webp', contents)
    assert.deepEqual(await readFile(path.join(root, 'products', 'a1', 'card.webp')), contents)
    await writeImmutableUpload(root, 'products/a1/card.webp', contents)
    await assert.rejects(writeImmutableUpload(root, 'products/a1/card.webp', Buffer.from('different')), /immutable|conflict/i)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('immutable upload rejects absolute keys, traversal, and symlink escapes', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mausam-upload-root-'))
  const outside = await mkdtemp(path.join(os.tmpdir(), 'mausam-upload-outside-'))
  try {
    await assert.rejects(writeImmutableUpload(root, '../outside.webp', Buffer.from('x')), /key|path|contain/i)
    await assert.rejects(writeImmutableUpload(root, path.join(outside, 'outside.webp'), Buffer.from('x')), /key|path|contain/i)
    await symlink(outside, path.join(root, 'escape'), 'junction')
    await assert.rejects(writeImmutableUpload(root, 'escape/outside.webp', Buffer.from('x')), /contain|outside/i)
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  }
})

test('stored upload cleanup removes only a contained regular file and is idempotent', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mausam-upload-cleanup-'))
  try {
    await writeImmutableUpload(root, 'catalogue/file.webp', Buffer.from('image'))
    assert.equal(await deleteStoredUpload(root, 'catalogue/file.webp'), true)
    assert.equal(await deleteStoredUpload(root, 'catalogue/file.webp'), false)
    await assert.rejects(deleteStoredUpload(root, '../outside.webp'), /key|path|contain/i)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('derivative keys are deterministic but scoped to their owning media record', () => {
  const hash = 'a'.repeat(64)
  const keyA = productImageDerivativeKey('6efc4d89-52d0-4c58-9a5f-02d7d063a871', hash)
  const keyB = productImageDerivativeKey('82e2f9a8-ef67-4ba2-91de-a40f4bb0a7a4', hash)
  assert.equal(keyA, productImageDerivativeKey('6efc4d89-52d0-4c58-9a5f-02d7d063a871', hash))
  assert.notEqual(keyA, keyB)
})
