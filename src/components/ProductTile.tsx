import { useProductVariant } from '../hooks/useProductVariant'
import type { StoreProduct } from '../types/commerce'
import { formatMoney } from '../utils/cartUtils'
import { getProductGallery, productPagePath, responsiveImageAttributes } from './productGallery'
import { ProductQuantityStepper } from './ProductVariantPicker'
import { Icon } from './ui/icons'

/**
 * Photo, name, price and a round cart button. Products with several variants send the
 * cart button to the product page so a variant is always chosen on purpose.
 * Pass tabIndex={-1} for decorative loop copies.
 */
export default function ProductTile({ product, sizes, tabIndex, rounded = true, showPrice = true, showCart = true, centered = false }: { product: StoreProduct; sizes: string; tabIndex?: number; rounded?: boolean; showPrice?: boolean; showCart?: boolean; centered?: boolean }) {
  const { addFeedback, addToBag, cartItem, maximumQuantity, isCartMutating, increaseQuantity, decreaseQuantity, canAdd } = useProductVariant(product)
  const cover = getProductGallery(product.images, product.image)[0]
  const { min, max } = product.priceRange
  const price = formatMoney(min.amount, min.currencyCode)
  const range = min.amount !== max.amount ? ` – ${formatMoney(max.amount, max.currencyCode)}` : ''
  const href = productPagePath(product.handle)
  const hasChoices = product.variants.length > 1
  const soldOut = !product.availableForSale
  const cartButton = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-ink/50 text-ink transition duration-200 hover:scale-110 hover:bg-ink hover:text-cream active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink'

  return (
    <article className="group flex h-full min-w-0 flex-col">
      <a href={href} tabIndex={-1} aria-hidden="true" className={`block overflow-hidden bg-beige ${centered ? 'aspect-[6/7]' : rounded ? 'aspect-[4/5]' : 'aspect-[3/4]'} ${rounded ? 'rounded-xl' : ''}`}>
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
      <div className={`mt-3 flex items-start gap-2 ${centered ? 'justify-center text-center' : 'justify-between'}`}>
        <div className="min-w-0">
          <h3 className="m-0 line-clamp-2 font-serif text-lg font-medium leading-tight text-ink sm:text-xl">
            <a href={href} tabIndex={tabIndex} className="text-inherit no-underline hover:text-maroon focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">{product.title}</a>
          </h3>
          {showPrice && (
            <p className="m-0 mt-1 font-serif text-lg tabular-nums text-ink">
              {hasChoices && <span className="mr-1 text-sm text-muted">From</span>}{price}{hasChoices ? '' : range}
            </p>
          )}
        </div>
        {showCart && !cartItem && (soldOut ? (
          <span className="mt-1 shrink-0 text-xs uppercase tracking-[0.1em] text-muted">Sold out</span>
        ) : hasChoices ? (
          <a href={href} tabIndex={tabIndex} aria-label={`Choose options for ${product.title}`} className={cartButton}><Icon name="cart" className="h-[18px] w-[18px]" /></a>
        ) : (
          <button type="button" onClick={() => void addToBag()} disabled={!canAdd} tabIndex={tabIndex} aria-label={addFeedback === 'error' ? `Try again: add ${product.title} to bag` : `Add ${product.title} to bag`} className={`${cartButton} disabled:cursor-not-allowed disabled:opacity-50`}>
            <Icon name="cart" className="h-[18px] w-[18px]" />
          </button>
        ))}
      </div>
      {showCart && cartItem && (
        <ProductQuantityStepper
          title={product.title}
          quantity={cartItem.quantity}
          maximumQuantity={maximumQuantity}
          disabled={isCartMutating}
          onIncrease={() => void increaseQuantity()}
          onDecrease={() => void decreaseQuantity()}
          tabIndex={tabIndex}
          className="animate-rise mt-2 w-full justify-between rounded-full"
        />
      )}
    </article>
  )
}
