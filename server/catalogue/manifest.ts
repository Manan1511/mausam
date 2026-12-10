export type CatalogueCategory = 'candles' | 'bouquets' | 'diffusers' | 'home-decor'

export interface CatalogueVariantDefinition {
  sourceKey: string
  title: string
  options: Readonly<Record<string, string>>
  pricePaise: number
  currency: 'INR'
  stockQuantity: 0
}

export interface CatalogueProductDefinition {
  sourceKey: string
  title: string
  category: CatalogueCategory
  description: string
  /** Source text kept for admin review, never copied into customer-facing descriptions. */
  internalSourceNote?: string
  variants: readonly CatalogueVariantDefinition[]
}

const diffuserFragranceNotes = [
  'Lemon Cello\nTop notes: splashes of bergamot and mandarin.\nHints of orange blossom, neroli or white florals for a breezy, Mediterranean coastal feel.\nBase: clean musk and light woods.',
  'Europe Trip\nIf you love visiting ZARA / H&M, this fragrance will remind you of those stores!\nTop notes: white jasmine and black vanilla.',
  'Eucalyptus with Mint\nFor lovers of spa-like fragrances.\nA perfect blend of both herbs to relax your senses.',
  'Cypress Sea\nClean, aquatic, woody and subtly refreshing — never overpowering.\nFeels like stepping into a premium, well-kept luxury car: clean, refined and effortlessly inviting.',
].join('\n\n')

const diffuserDescription = [
  'Car & washroom diffusers come in four exciting fragrances:',
  diffuserFragranceNotes,
  'Lasts 25–30 days, depending on the weather.',
].join('\n\n')

function variant(
  sourceKey: string,
  title: string,
  pricePaise: number,
  options: Readonly<Record<string, string>> = {},
): CatalogueVariantDefinition {
  return { sourceKey, title, pricePaise, currency: 'INR', stockQuantity: 0, options }
}

const standardVariant = (sourceKey: string, pricePaise: number) => [
  variant(`${sourceKey}-standard`, 'Standard', pricePaise),
] as const

export const catalogueManifest: readonly CatalogueProductDefinition[] = [
  {
    sourceKey: 'baby-shower-gift-bouquet',
    title: 'Baby Shower Gift Bouquet',
    category: 'bouquets',
    description: '',
    variants: standardVariant('baby-shower-gift-bouquet', 269_900),
  },
  {
    sourceKey: 'blooming-roses-basket-bouquet',
    title: 'Blooming Roses Basket Bouquet',
    category: 'bouquets',
    description: '',
    variants: standardVariant('blooming-roses-basket-bouquet', 499_900),
  },
  {
    sourceKey: 'diwali-mithai-platter',
    title: 'Diwali Mithai Platter',
    category: 'home-decor',
    description: '',
    variants: standardVariant('diwali-mithai-platter', 149_900),
  },
  {
    sourceKey: 'push-thali-golden-urli',
    title: 'Push Thali Golden Urli',
    category: 'home-decor',
    description: '',
    variants: [
      variant('push-thali-golden-urli-4-5-in', '4.5 inches', 69_900, { Size: '4.5 inches' }),
      variant('push-thali-golden-urli-5-5-in', '5.5 inches', 99_900, { Size: '5.5 inches' }),
    ],
  },
  {
    sourceKey: 'lotus-bloom-urli',
    title: 'Lotus Bloom Urli',
    category: 'home-decor',
    description: '',
    variants: [variant('lotus-bloom-urli-4-5-in', '4.5 inches', 69_900, { Size: '4.5 inches' })],
  },
  {
    sourceKey: 'marigold-urli',
    title: 'Marigold Urli',
    category: 'home-decor',
    description: '',
    variants: standardVariant('marigold-urli', 69_900),
  },
  {
    sourceKey: 'wooden-jar-polar-theme-urli',
    title: 'Wooden Jar Polar Theme Urli',
    category: 'home-decor',
    description: '',
    variants: [variant('wooden-jar-polar-theme-urli-4-in', '4 inches', 89_900, { Size: '4 inches' })],
  },
  {
    sourceKey: 'gold-bar-wooden-urli-candles',
    title: 'Gold Bar Wooden Urli Candles',
    category: 'home-decor',
    description: '',
    variants: standardVariant('gold-bar-wooden-urli-candles', 89_900),
  },
  {
    sourceKey: 'kamal-talai-big-lotus-urli',
    title: 'Kamal Talai Big Lotus Urli',
    category: 'home-decor',
    description: '',
    variants: [variant('kamal-talai-big-lotus-urli-6-in', '6 inches', 179_900, { Size: '6 inches' })],
  },
  {
    sourceKey: 'bell-jar-candle',
    title: 'Bell Jar Candle',
    category: 'candles',
    description: 'Wild flora with citrus notes',
    variants: standardVariant('bell-jar-candle', 299_900),
  },
  {
    sourceKey: 'round-lotus-candle',
    title: 'Round Lotus Candle',
    category: 'candles',
    description: '',
    variants: standardVariant('round-lotus-candle', 119_900),
  },
  {
    sourceKey: 'boat-shape-orchid-candle',
    title: 'Boat-Shape Orchid Candle',
    category: 'candles',
    description: '',
    variants: standardVariant('boat-shape-orchid-candle', 119_900),
  },
  {
    sourceKey: 'bvlgari-serpentine-candles',
    title: 'Bvlgari Serpentine Candles',
    category: 'candles',
    description: '',
    variants: [
      variant('bvlgari-serpentine-candles-set-2', 'Set of 2', 49_900, { Set: '2' }),
      variant('bvlgari-serpentine-candles-set-3', 'Set of 3', 69_900, { Set: '3' }),
    ],
  },
  {
    sourceKey: 'mini-votive-glass-jar-candles',
    title: 'Mini Votive Glass Jar Candles',
    category: 'candles',
    description: '',
    variants: [variant('mini-votive-glass-jar-candles-set-4', 'Set of 4', 99_900, { Set: '4' })],
  },
  {
    sourceKey: 'mini-lotus-jars',
    title: 'Mini Lotus Jars',
    category: 'candles',
    description: '',
    variants: standardVariant('mini-lotus-jars', 29_900),
  },
  {
    sourceKey: 'venus-candle',
    title: 'Venus Candle',
    category: 'candles',
    description: 'Blindfolded lady with metallic gold paint',
    variants: standardVariant('venus-candle', 89_900),
  },
  {
    sourceKey: 'vase-candle',
    title: 'Vase Candle',
    category: 'candles',
    description: '',
    internalSourceNote: 'Behind the blindfolded lady',
    variants: standardVariant('vase-candle', 79_900),
  },
  {
    sourceKey: 'taper-candles',
    title: 'Taper Candles',
    category: 'candles',
    description: 'Cherry red',
    variants: [variant('taper-candles-set-6', 'Set of 6 — Cherry red', 109_900, { Set: '6', Colour: 'Cherry red' })],
  },
  {
    sourceKey: 'cake-candle',
    title: 'Cake Candle',
    category: 'candles',
    description: '',
    variants: [
      variant('cake-candle-round', 'Round', 145_000, { Shape: 'Round' }),
      variant('cake-candle-heart-shaped', 'Heart Shaped', 145_000, { Shape: 'Heart Shaped' }),
    ],
  },
  {
    sourceKey: 'blue-orchid-blossom-candle',
    title: 'Blue Orchid Blossom Candle',
    category: 'candles',
    description: 'Golden-touch glass jar',
    variants: standardVariant('blue-orchid-blossom-candle', 89_900),
  },
  {
    sourceKey: 'wine-jar-collection',
    title: 'Wine Jar Collection',
    category: 'candles',
    description: '',
    variants: [
      variant('wine-jar-collection-set', 'Set of Wine Jars', 250_000, { Option: 'Set of Wine Jars' }),
      variant('wine-jar-collection-single-bigger', 'Single Jar — Bigger', 160_000, { Option: 'Single Jar — Bigger' }),
      variant('wine-jar-collection-single-small', 'Single Jar — Small', 100_000, { Option: 'Single Jar — Small' }),
    ],
  },
  {
    sourceKey: 'car-diffuser',
    title: 'Car Diffuser',
    category: 'diffusers',
    description: `${diffuserDescription}\n\nAvailable in 10 ml.`,
    variants: ['Lemon Cello', 'Europe Trip', 'Eucalyptus with Mint', 'Cypress Sea'].map((fragrance) => variant(
      `car-diffuser-10-ml-${fragrance.toLowerCase().replaceAll(' ', '-')}`,
      `10 ml — ${fragrance}`,
      29_900,
      { Size: '10 ml', Fragrance: fragrance },
    )),
  },
  {
    sourceKey: 'bathroom-diffuser',
    title: 'Bathroom Diffuser',
    category: 'diffusers',
    description: [
      'Introducing a whole new range of exclusive fragrances for your bathrooms and living areas!',
      'Available in 50 ml / 100 ml sizes.',
      diffuserDescription,
    ].join('\n\n'),
    variants: ['50 ml', '100 ml'].flatMap((size) => ['Lemon Cello', 'Europe Trip', 'Eucalyptus with Mint', 'Cypress Sea'].map((fragrance) => variant(
      `bathroom-diffuser-${size.toLowerCase().replaceAll(' ', '-')}-${fragrance.toLowerCase().replaceAll(' ', '-')}`,
      `${size} — ${fragrance}`,
      size === '50 ml' ? 89_900 : 129_900,
      { Size: size, Fragrance: fragrance },
    ))),
  },
  {
    sourceKey: 'floral-fragrance-diffuser',
    title: 'Floral Fragrance Diffuser',
    category: 'diffusers',
    description: '',
    variants: standardVariant('floral-fragrance-diffuser', 249_900),
  },
]

export const excludedCatalogueItems = [
  {
    sourceKey: 'reed-diffuser',
    title: 'Reed Diffuser',
    reason: 'The catalogue gives 50 ml / 100 ml sizes but no prices.',
  },
  {
    sourceKey: 'unnamed-special-offer',
    title: 'Special Offer',
    reason: 'The source lists dimensions and a discounted price but gives no product identity.',
  },
] as const
