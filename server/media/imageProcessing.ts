import sharp from 'sharp'
import { createHash } from 'node:crypto'

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const MAX_INPUT_PIXELS = 40_000_000
const MAX_OUTPUT_BYTES = 12 * 1024 * 1024

export interface OptimizedImage {
  buffer: Buffer
  width: number
  height: number
  sourceFormat: 'jpeg' | 'png' | 'webp'
}

export type ProductImageDerivativeKind = 'canonical' | 'card' | 'thumbnail'

export interface ProductImageDerivative {
  kind: ProductImageDerivativeKind
  buffer: Buffer
  width: number
  height: number
  byteSize: number
  sha256: string
  mimeType: 'image/webp'
}

export interface ProductImageDerivatives {
  sourceFormat: 'jpeg' | 'png' | 'webp'
  sourceWidth: number
  sourceHeight: number
  canonical: ProductImageDerivative
  card: ProductImageDerivative
  thumbnail: ProductImageDerivative
}

export async function optimizeUploadedImage(input: Buffer): Promise<OptimizedImage> {
  if (!Buffer.isBuffer(input) || input.length === 0 || input.length > MAX_UPLOAD_BYTES) {
    throw new TypeError('The uploaded image size is invalid.')
  }
  try {
    const image = sharp(input, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS, animated: false })
    const metadata = await image.metadata()
    if (!metadata.width || !metadata.height || !['jpeg', 'png', 'webp'].includes(metadata.format ?? '')) {
      throw new TypeError('Upload a JPEG, PNG, or WebP image.')
    }
    const result = await image.rotate()
      .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toBuffer({ resolveWithObject: true })
    if (result.data.length > MAX_OUTPUT_BYTES) throw new TypeError('The optimized image is too large.')
    return {
      buffer: result.data,
      width: result.info.width,
      height: result.info.height,
      sourceFormat: metadata.format as OptimizedImage['sourceFormat'],
    }
  } catch (error) {
    if (error instanceof TypeError) throw error
    throw new TypeError('The uploaded file is not a valid supported image.')
  }
}

export async function optimizeProductImage(input: Buffer): Promise<ProductImageDerivatives> {
  if (!Buffer.isBuffer(input) || input.length === 0 || input.length > MAX_UPLOAD_BYTES) {
    throw new TypeError('The product image size is invalid.')
  }

  try {
    const image = sharp(input, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS, animated: false })
    const metadata = await image.metadata()
    if (!metadata.width || !metadata.height || !['jpeg', 'png', 'webp'].includes(metadata.format ?? '')) {
      throw new TypeError('Use a JPEG, PNG, or WebP product image.')
    }

    const swapsDimensions = [5, 6, 7, 8].includes(metadata.orientation ?? 1)
    const sourceWidth = swapsDimensions ? metadata.height : metadata.width
    const sourceHeight = swapsDimensions ? metadata.width : metadata.height
    const outputBytesByDimensions = new Map<string, Buffer>()

    const makeDerivative = async (kind: ProductImageDerivativeKind, bound: number): Promise<ProductImageDerivative> => {
      const result = await sharp(input, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS, animated: false })
        .rotate()
        .resize({ width: bound, height: bound, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82, effort: 4 })
        .toBuffer({ resolveWithObject: true })
      if (result.data.length > MAX_OUTPUT_BYTES) throw new TypeError('The optimized product image is too large.')

      const dimensionsKey = `${result.info.width}x${result.info.height}`
      const cached = outputBytesByDimensions.get(dimensionsKey)
      const buffer = cached ?? result.data
      if (!cached) outputBytesByDimensions.set(dimensionsKey, buffer)
      return {
        kind,
        buffer,
        width: result.info.width,
        height: result.info.height,
        byteSize: buffer.byteLength,
        sha256: createHash('sha256').update(buffer).digest('hex'),
        mimeType: 'image/webp',
      }
    }

    const [canonical, card, thumbnail] = await Promise.all([
      makeDerivative('canonical', 1600),
      makeDerivative('card', 640),
      makeDerivative('thumbnail', 160),
    ])
    if (!canonical || !card || !thumbnail) throw new TypeError('Could not create product image derivatives.')

    return {
      sourceFormat: metadata.format as ProductImageDerivatives['sourceFormat'],
      sourceWidth,
      sourceHeight,
      canonical,
      card,
      thumbnail,
    }
  } catch (error) {
    if (error instanceof TypeError) throw error
    throw new TypeError('The product file is not a valid supported image.')
  }
}
