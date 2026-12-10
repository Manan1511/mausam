import assert from 'node:assert/strict'
import sharp from 'sharp'
import test from 'node:test'
import { optimizeProductImage, optimizeUploadedImage } from '../server/media/imageProcessing.ts'

test('media upload validates real image bytes and produces a bounded WebP derivative', async () => {
  const source = await sharp({ create: { width: 12, height: 8, channels: 3, background: '#bfa16f' } }).png().toBuffer()
  const result = await optimizeUploadedImage(source)
  const metadata = await sharp(result.buffer).metadata()
  assert.equal(result.sourceFormat, 'png')
  assert.equal(metadata.format, 'webp')
  assert.equal(metadata.width, 12)
  assert.equal(metadata.height, 8)
  assert.ok(result.buffer.byteLength < source.byteLength + 1024)
})

test('media upload rejects corrupt, oversized, and unsupported image data', async () => {
  await assert.rejects(optimizeUploadedImage(Buffer.from('not an image')))
  await assert.rejects(optimizeUploadedImage(Buffer.alloc(10 * 1024 * 1024 + 1)))
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>')
  await assert.rejects(optimizeUploadedImage(svg))
})

test('product derivatives fit canonical, card, and thumbnail bounds without enlarging', async () => {
  const largeSource = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#aa7755' } }).jpeg().toBuffer()
  const large = await optimizeProductImage(largeSource)
  assert.deepEqual([large.canonical.width, large.canonical.height], [1600, 800])
  assert.deepEqual([large.card.width, large.card.height], [640, 320])
  assert.deepEqual([large.thumbnail.width, large.thumbnail.height], [160, 80])
  assert.equal(large.canonical.mimeType, 'image/webp')
  assert.equal(large.canonical.byteSize, large.canonical.buffer.byteLength)
  assert.equal(large.canonical.sha256.length, 64)

  const smallSource = await sharp({ create: { width: 80, height: 40, channels: 3, background: '#ddccbb' } }).png().toBuffer()
  const small = await optimizeProductImage(smallSource)
  assert.deepEqual([small.canonical.width, small.canonical.height], [80, 40])
  assert.deepEqual([small.card.width, small.card.height], [80, 40])
  assert.deepEqual([small.thumbnail.width, small.thumbnail.height], [80, 40])
  assert.equal(small.canonical.sha256, small.card.sha256)
  assert.equal(small.card.sha256, small.thumbnail.sha256)
})

test('product derivatives apply EXIF orientation and hash the actual optimized bytes', async () => {
  const orientedSource = await sharp({ create: { width: 300, height: 100, channels: 3, background: '#bb8866' } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer()
  const result = await optimizeProductImage(orientedSource)
  assert.deepEqual([result.canonical.width, result.canonical.height], [100, 300])
  assert.equal(result.canonical.sha256, (await import('node:crypto')).createHash('sha256').update(result.canonical.buffer).digest('hex'))
})

test('product derivatives reject corrupt and unsupported content', async () => {
  await assert.rejects(optimizeProductImage(Buffer.from('not an image')), /image/i)
  await assert.rejects(optimizeProductImage(Buffer.from('<svg/>')), /image/i)
})
