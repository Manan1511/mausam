import type { StorefrontMedia } from '../types/commerce.js'

export const MAX_PRODUCT_GALLERY_IMAGES = 40

export function addProductGalleryImage(
  images: readonly StorefrontMedia[],
  image: StorefrontMedia,
): StorefrontMedia[] {
  if (images.some((candidate) => candidate.id === image.id)) return images.map((candidate) => ({ ...candidate }))
  if (images.length >= MAX_PRODUCT_GALLERY_IMAGES) {
    throw new RangeError(`A product can have no more than ${MAX_PRODUCT_GALLERY_IMAGES} images.`)
  }
  return [...images.map((candidate) => ({ ...candidate })), { ...image }]
}

export function removeProductGalleryImage(
  images: readonly StorefrontMedia[],
  imageId: string,
): StorefrontMedia[] {
  return images.filter((image) => image.id !== imageId).map((image) => ({ ...image }))
}

export function moveProductGalleryImage(
  images: readonly StorefrontMedia[],
  fromIndex: number,
  toIndex: number,
): StorefrontMedia[] {
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex) ||
    fromIndex < 0 || fromIndex >= images.length || toIndex < 0 || toIndex >= images.length) {
    return images.map((image) => ({ ...image }))
  }
  const reordered = images.map((image) => ({ ...image }))
  const [selected] = reordered.splice(fromIndex, 1)
  if (selected) reordered.splice(toIndex, 0, selected)
  return reordered
}

export function chooseProductGalleryCover(
  images: readonly StorefrontMedia[],
  imageId: string,
): StorefrontMedia[] {
  const index = images.findIndex((image) => image.id === imageId)
  return index < 0 ? images.map((image) => ({ ...image })) : moveProductGalleryImage(images, index, 0)
}

export function updateProductGalleryAltText(
  images: readonly StorefrontMedia[],
  imageId: string,
  altText: string,
): StorefrontMedia[] {
  return images.map((image) => image.id === imageId ? { ...image, altText } : { ...image })
}
