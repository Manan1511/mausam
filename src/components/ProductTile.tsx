import { useProductVariant } from '../hooks/useProductVariant'
import type { StoreProduct } from '../types/commerce'
import { formatMoney } from '../utils/cartUtils'
import { getProductGallery, productPagePath, responsiveImageAttributes } from './productGallery'
import { ProductQuantityStepper, ProductVariantSelect } from './ProductVariantPicker'

/** Big photo, name, price and an add-to-bag button. Pass tabIndex={-1} for decorative loop copies. */
export default function ProductTile({ product, sizes, tabIndex }: { product: StoreProduct; sizes: string; tabIndex?: number }) {
  const { variantId, setVariantId, canAdd, addFeedback, addToBag, cartItem, maximumQuantity, isCartMutating, increaseQuantity, decreaseQuantity } = useProductVariant(product)
  const cover = getProductGallery(product.images, product.image)[0]
  const { min, max } = product.priceRange
  const price = formatMoney(min.amount, min.currencyCode)
  const range = min.amount !== max.amount ? ` – ${formatMoney(max.amount, max.currencyCode)}` : ''
  const href = productPagePath(product.handle)

  return (
    <article className="group flex h-full min-w-0 flex-col">
      {/* The name link below is the keyboard stop; the photo is a larger touch/click target for the same page. */}
      <a href={href} tabIndex={-1} aria-hidden="true" className="block aspect-[4/5] overflow-hidden bg-[#f2efea]">
        {cover && (
          <img
            {...responsiveImageAttributes(cover, sizes)}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        )}
      </a>
      <h3 className="m-0 mt-2 line-clamp-2 text-[15px] font-medium leading-snug text-ink">
        <a href={href} tabIndex={tabIndex} className="text-inherit no-underline hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
          {product.title}
        </a>
      </h3>
      <p className="m-0 mt-0.5 text-[15px] tabular-nums text-ink">{price}{range}</p>
      <div className="mt-auto pt-2">
        <ProductVariantSelect product={product} value={variantId} onChange={setVariantId} className="mb-2" tabIndex={tabIndex} />
        {cartItem ? (
          <ProductQuantityStepper
            title={product.title}
            quantity={cartItem.quantity}
            maximumQuantity={maximumQuantity}
            disabled={isCartMutating}
            onIncrease={() => void increaseQuantity()}
            onDecrease={() => void decreaseQuantity()}
            tabIndex={tabIndex}
            className="w-full justify-between"
          />
        ) : (
          <button
            type="button"
            onClick={() => void addToBag()}
            disabled={!canAdd}
            tabIndex={tabIndex}
            aria-label={`Add ${product.title} to bag`}
            className="inline-flex min-h-11 w-full items-center justify-center border border-ink text-xs font-medium uppercase tracking-[0.1em] text-ink transition-colors hover:bg-ink hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:border-border disabled:text-muted disabled:hover:bg-transparent disabled:hover:text-muted"
          >
            {!product.availableForSale ? 'Sold out' : addFeedback === 'error' ? 'Try again' : 'Add to bag'}
          </button>
        )}
      </div>
    </article>
  )
}
