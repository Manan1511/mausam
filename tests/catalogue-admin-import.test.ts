import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  createCatalogueImportState,
  readCatalogueImportState,
  targetFingerprint,
  updateCatalogueImportState,
  verifyCatalogueSourceUpload,
} from '../server/catalogue/adminImport.ts'
import type { ReviewedProductImage } from '../server/catalogue/imageManifest.ts'

test('source upload accepts only an included manifest path with its exact reviewed hash', () => {
  const bytes = Buffer.from('reviewed image fixture')
  const image: ReviewedProductImage = {
    relativePath: 'Candle/cover.jpeg',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    disposition: 'include',
    productSourceKey: 'candle',
    altText: 'Candle',
    position: 0,
    isCover: true,
  }

  assert.equal(verifyCatalogueSourceUpload(image.relativePath, bytes, [image]).relativePath, image.relativePath)
  assert.throws(() => verifyCatalogueSourceUpload('Candle/other.jpeg', bytes, [image]), /not included/i)
  assert.throws(() => verifyCatalogueSourceUpload('../cover.jpeg', bytes, [image]), /not included|unsafe/i)
  assert.throws(() => verifyCatalogueSourceUpload(image.relativePath, Buffer.from('changed'), [image]), /hash/i)
})

test('source upload rejects reviewed exclusions even if their bytes match', () => {
  const bytes = Buffer.from('excluded fixture')
  const image: ReviewedProductImage = {
    relativePath: 'Candle/excluded.jpeg',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    disposition: 'exclude',
    exclusionReason: 'Not confidently identified',
  }
  assert.throws(() => verifyCatalogueSourceUpload(image.relativePath, bytes, [image]), /not included/i)
})

test('database target fingerprint is deterministic and excludes credentials', () => {
  const target = { host: 'DB.Example', port: 3306, name: 'mausam_test' }
  assert.equal(targetFingerprint(target), targetFingerprint({ ...target, host: 'db.example' }))
  assert.match(targetFingerprint(target), /^[a-f0-9]{64}$/)
  assert.notEqual(targetFingerprint(target), targetFingerprint({ ...target, name: 'another_db' }))
})

test('catalogue import state resumes for its owner and refuses a different owner or target', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mausam-import-state-'))
  try {
    const initial = createCatalogueImportState('admin-a', 'mausam_test', 'a'.repeat(64))
    await updateCatalogueImportState(root, (current) => current ?? initial)
    const resumed = await readCatalogueImportState(root, 'admin-a', 'mausam_test', 'a'.repeat(64))
    assert.deepEqual(resumed, initial)
    await assert.rejects(readCatalogueImportState(root, 'admin-b', 'mausam_test', 'a'.repeat(64)), /another administrator/i)
    await assert.rejects(readCatalogueImportState(root, 'admin-a', 'mausam_test', 'b'.repeat(64)), /different database target/i)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('catalogue import state updates serialize and preserve independent product results', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mausam-import-state-lock-'))
  try {
    await Promise.all([
      updateCatalogueImportState(root, (current) => ({
        ...(current ?? createCatalogueImportState('admin-a', 'mausam_test', 'a'.repeat(64))),
        appliedSourceKeys: ['first'],
      })),
      updateCatalogueImportState(root, (current) => ({
        ...(current ?? createCatalogueImportState('admin-a', 'mausam_test', 'a'.repeat(64))),
        dryRunSourceKeys: ['second'],
      })),
    ])
    const state = await readCatalogueImportState(root, 'admin-a', 'mausam_test', 'a'.repeat(64))
    assert.deepEqual(state?.appliedSourceKeys, ['first'])
    assert.deepEqual(state?.dryRunSourceKeys, ['second'])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
