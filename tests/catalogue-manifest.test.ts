import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { catalogueManifest, excludedCatalogueItems } from '../server/catalogue/manifest.ts';
import { reviewedImageManifest } from '../server/catalogue/imageManifest.ts';

const productByKey = new Map(catalogueManifest.map((product) => [product.sourceKey, product]));

test('catalogue contains 24 stable products and 39 zero-stock variants', () => {
  assert.equal(catalogueManifest.length, 24);
  assert.equal(new Set(catalogueManifest.map((product) => product.sourceKey)).size, 24);
  assert.equal(catalogueManifest.reduce((sum, product) => sum + product.variants.length, 0), 39);

  for (const product of catalogueManifest) {
    assert.ok(product.sourceKey.length > 0, `${product.title} needs a stable source key`);
    assert.ok(['candles', 'bouquets', 'diffusers', 'home-decor'].includes(product.category));
    for (const variant of product.variants) {
      assert.ok(Number.isSafeInteger(variant.pricePaise) && variant.pricePaise > 0);
      assert.equal(variant.stockQuantity, 0);
      assert.equal(variant.currency, 'INR');
    }
  }
});

test('confirmed Bvlgari set prices use literal paise values', () => {
  const variants = productByKey.get('bvlgari-serpentine-candles')?.variants ?? [];
  assert.deepEqual(variants.map(({ options, pricePaise }) => [options, pricePaise]), [
    [{ Set: '2' }, 49_900],
    [{ Set: '3' }, 69_900],
  ]);
});

test('car and bathroom diffuser variants preserve every source size and fragrance combination', () => {
  const fragrances = ['Lemon Cello', 'Europe Trip', 'Eucalyptus with Mint', 'Cypress Sea'];
  const carVariants = productByKey.get('car-diffuser')?.variants ?? [];
  assert.deepEqual(carVariants.map(({ options, pricePaise }) => [options, pricePaise]), fragrances.map((Fragrance) => [
    { Size: '10 ml', Fragrance },
    29_900,
  ]));

  const bathroomVariants = productByKey.get('bathroom-diffuser')?.variants ?? [];
  assert.deepEqual(bathroomVariants.map(({ options, pricePaise }) => [options, pricePaise]), [
    ...['50 ml', '100 ml'].flatMap((Size) => fragrances.map((Fragrance) => [
      { Size, Fragrance },
      Size === '50 ml' ? 89_900 : 129_900,
    ])),
  ]);
});

test('the confirmed product-price source mappings remain exact', () => {
  const expected: Array<[string, number[]]> = [
    ['baby-shower-gift-bouquet', [269_900]],
    ['blooming-roses-basket-bouquet', [499_900]],
    ['diwali-mithai-platter', [149_900]],
    ['push-thali-golden-urli', [69_900, 99_900]],
    ['lotus-bloom-urli', [69_900]],
    ['marigold-urli', [69_900]],
    ['wooden-jar-polar-theme-urli', [89_900]],
    ['gold-bar-wooden-urli-candles', [89_900]],
    ['kamal-talai-big-lotus-urli', [179_900]],
    ['bell-jar-candle', [299_900]],
    ['round-lotus-candle', [119_900]],
    ['boat-shape-orchid-candle', [119_900]],
    ['bvlgari-serpentine-candles', [49_900, 69_900]],
    ['mini-votive-glass-jar-candles', [99_900]],
    ['mini-lotus-jars', [29_900]],
    ['venus-candle', [89_900]],
    ['vase-candle', [79_900]],
    ['taper-candles', [109_900]],
    ['cake-candle', [145_000, 145_000]],
    ['blue-orchid-blossom-candle', [89_900]],
    ['wine-jar-collection', [250_000, 160_000, 100_000]],
    ['car-diffuser', [29_900, 29_900, 29_900, 29_900]],
    ['bathroom-diffuser', [89_900, 89_900, 89_900, 89_900, 129_900, 129_900, 129_900, 129_900]],
    ['floral-fragrance-diffuser', [249_900]],
  ];

  assert.deepEqual(expected.map(([key]) => key).sort(), [...productByKey.keys()].sort());
  for (const [key, prices] of expected) {
    assert.deepEqual(productByKey.get(key)?.variants.map(({ pricePaise }) => pricePaise), prices, key);
  }
});

test('unpriced Reed Diffuser and unidentified special offer remain excluded', () => {
  assert.deepEqual(excludedCatalogueItems.map(({ sourceKey }) => sourceKey).sort(), [
    'reed-diffuser',
    'unnamed-special-offer',
  ]);
  assert.ok(excludedCatalogueItems.every(({ reason }) => reason.trim().length > 0));
});

test('every source image has an explicit visual-review disposition', () => {
  assert.equal(reviewedImageManifest.length, 89);
  assert.ok(reviewedImageManifest.every((image) => /^[a-f0-9]{64}$/.test(image.sha256)));
  assert.ok(reviewedImageManifest.every((image) => !image.relativePath.startsWith('/')
    && !image.relativePath.split('/').includes('..')));
  assert.ok(reviewedImageManifest.every((image) => image.disposition === 'include'
    ? Boolean(image.productSourceKey && image.altText && Number.isInteger(image.position))
    : Boolean(image.exclusionReason)));

  const accepted = reviewedImageManifest.filter((image) => image.disposition === 'include');
  assert.equal(new Set(accepted.map((image) => image.sha256)).size, accepted.length);
  for (const [key, images] of Map.groupBy(accepted, (image) => image.productSourceKey)) {
    assert.equal(images.filter((image) => image.isCover).length, 1, `${key} has one cover`);
    assert.deepEqual(images.map((image) => image.position).sort(), images.map((_, index) => index));
  }
});

test('reviewed image paths still resolve to the reviewed source bytes', async () => {
  for (const image of reviewedImageManifest) {
    const file = path.resolve('Products', ...image.relativePath.split('/'));
    const bytes = await readFile(file);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), image.sha256, image.relativePath);
  }
});
