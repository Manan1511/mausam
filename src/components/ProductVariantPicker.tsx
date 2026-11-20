import type { StoreProduct, StoreVariant } from '../types/commerce'
import { formatMoney } from '../utils/cartUtils'

export function ProductVariantSelect({
  product,
  value,
  onChange,
  className = '',
  tabIndex,
}: {
  product: StoreProduct
  value: string
  onChange: (value: string) => void
  className?: string
  tabIndex?: number
}) {
  if (product.variants.length <= 1) return null

  return (
    <label className={`block ${className}`}>
      <span className="sr-only">Choose an option for {product.title}</span>
      <select
        value={value}
        tabIndex={tabIndex}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 w-full min-w-0 border border-border bg-white px-2.5 py-2 pr-6 text-xs leading-5 text-ink focus:border-ink focus:outline-none"
        aria-label={`Choose an option for ${product.title}`}
      >
        <option value="">Choose an option</option>
        {product.variants.map((variant) => (
          <option key={variant.id} value={variant.id} disabled={!variant.availableForSale}>
            {variantLabel(variant)}
          </option>
        ))}
      </select>
    </label>
  )
}

export function ProductQuantityStepper({
  title,
  quantity,
  maximumQuantity,
  disabled,
  onIncrease,
  onDecrease,
  className = '',
  tabIndex,
}: {
  title: string
  quantity: number
  maximumQuantity: number
  disabled: boolean
  onIncrease: () => void
  onDecrease: () => void
  className?: string
  tabIndex?: number
}) {
  return <div role="group" aria-label={`${title} quantity in bag`} className={`inline-flex min-h-11 items-center border border-ink bg-white text-ink ${className}`}>
    <button type="button" onClick={onDecrease} disabled={disabled} tabIndex={tabIndex} aria-label={quantity === 1 ? `Remove ${title} from bag` : `Decrease ${title} quantity`} className="inline-flex h-11 w-11 items-center justify-center text-lg hover:bg-beige disabled:cursor-wait disabled:opacity-50">−</button>
    <output aria-live="polite" className="min-w-9 text-center text-sm tabular-nums">{quantity}</output>
    <button type="button" onClick={onIncrease} disabled={disabled || quantity >= maximumQuantity} tabIndex={tabIndex} aria-label={`Increase ${title} quantity`} className="inline-flex h-11 w-11 items-center justify-center text-lg hover:bg-beige disabled:cursor-not-allowed disabled:opacity-50">+</button>
  </div>
}

function variantLabel(variant: StoreVariant): string {
  const title = variant.title === 'Default Title'
    ? variant.selectedOptions.map((option) => option.value).filter(Boolean).join(' / ') || 'Standard'
    : variant.title
  return `${title} · ${formatMoney(variant.price.amount, variant.price.currencyCode)}`
}
