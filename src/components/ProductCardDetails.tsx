import type { StoreProduct } from '../types/commerce'

interface ProductCardDetailsProps {
  product: Pick<StoreProduct, 'description' | 'specs'>
}

const DESCRIPTION_PREVIEW_LIMIT = 150

function getDescriptionPreview(description: string) {
  const cutoff = description.lastIndexOf(' ', DESCRIPTION_PREVIEW_LIMIT)
  const previewEnd = cutoff > 90 ? cutoff : DESCRIPTION_PREVIEW_LIMIT
  return `${description.slice(0, previewEnd).trimEnd()}…`
}

export function ProductCardDetails({ product }: ProductCardDetailsProps) {
  const description = product.description?.trim() ?? ''
  const isLongDescription = description.length > DESCRIPTION_PREVIEW_LIMIT

  if (!description && !product.specs.material && !product.specs.burnTime) return null

  return (
    <div className="mt-2 space-y-1.5 text-xs leading-5 text-muted">
      {description && (isLongDescription ? (
        <div>
          <p className="m-0 line-clamp-2">{getDescriptionPreview(description)}</p>
          <details className="group/description mt-1">
            <summary className="inline-flex min-h-8 cursor-pointer list-none items-center text-[11px] font-medium text-[#625b50] underline decoration-[#bfa77a] underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink [&::-webkit-details-marker]:hidden">
              <span className="group-open/description:hidden">Read full description</span>
              <span className="hidden group-open/description:inline">Show less</span>
            </summary>
            <p className="mt-1 whitespace-pre-line">{description}</p>
          </details>
        </div>
      ) : <p className="m-0 whitespace-pre-line">{description}</p>)}
      {product.specs.material && <p className="m-0">Materials: {product.specs.material}</p>}
      {product.specs.burnTime && <p className="m-0">Burn time: {product.specs.burnTime}</p>}
    </div>
  )
}
