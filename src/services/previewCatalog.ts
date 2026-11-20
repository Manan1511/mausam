import { bestsellers, productsByCategory } from '../data.js'
import type { StoreProduct, StoreProductCategory } from '../types/commerce.js'

function parsePreviewPrice(value: string): string {
  const amount = Number(value.replace(/[^\d.]/g, ''))
  return Number.isFinite(amount) ? amount.toFixed(2) : '0.00'
}

function mapPreviewProduct(product: {
  id: string
  name: string
  category: StoreProductCategory
  subtitle: string
  description: string
  price: string
  image: string
  badge?: string
  specs: StoreProduct['specs']
}): StoreProduct {
  const amount = parsePreviewPrice(product.price)
  const price = { amount, currencyCode: 'INR' as const }
  const image = { url: product.image, altText: product.name }
  const images = [{
    id: `preview:image:${product.id}`,
    url: product.image,
    altText: product.name,
    width: null,
    height: null,
    srcSet: '',
    position: 0,
  }]

  return {
    id: `preview:${product.id}`,
    handle: product.id,
    title: product.name,
    category: product.category,
    subtitle: product.subtitle,
    badge: product.badge ?? null,
    description: product.description,
    vendor: 'Mausam Artwork',
    availableForSale: true,
    image,
    images,
    priceRange: { min: price, max: price },
    variants: [
      {
        id: `preview:variant:${product.id}`,
        title: 'Standard',
        sku: null,
        availableForSale: true,
        availableQuantity: 99,
        price,
        selectedOptions: [],
      },
    ],
    specs: product.specs,
  }
}

export const previewProducts: StoreProduct[] = [
  ...Object.values(productsByCategory).flat(),
].map(mapPreviewProduct)

export const previewFeaturedProducts: StoreProduct[] = bestsellers.flatMap((item) => {
  const matchingProduct = previewProducts.find((product) => product.image?.url === item.image)
  const amount = parsePreviewPrice(item.price)
  const price = { amount, currencyCode: 'INR' as const }

  if (matchingProduct) {
    return [
      {
        ...matchingProduct,
        title: item.name,
        subtitle: item.notes,
        description: item.notes,
        priceRange: { min: price, max: price },
        variants: matchingProduct.variants.map((variant) => ({ ...variant, price })),
      },
    ]
  }

  return [
    mapPreviewProduct({
      id: item.id,
      name: item.name,
      category: item.category,
      subtitle: item.notes,
      description: item.notes,
      price: item.price,
      image: item.image,
      specs: {},
    }),
  ]
})
