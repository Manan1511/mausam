import { useState } from 'react'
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
        className="min-h-11 w-full min-w-0 border border-border bg-surface px-2.5 py-2 pr-6 text-xs leading-5 text-ink focus:border-ink focus:outline-none"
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
  return <div role="group" aria-label={`${title} quantity in bag`} className={`inline-flex min-h-11 items-center overflow-hidden border border-ink bg-surface text-ink ${className}`}>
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

/**
 * One control per option (for example Scent and Size): buttons for short lists, a dropdown for long ones.
 * Reports the matching variant id once every option is chosen, and an empty string until then.
 */
export function ProductOptions({ product, value, onChange }: { product: StoreProduct; value: string; onChange: (value: string) => void }) {
  const current = product.variants.find((variant) => variant.id === value)
  const [chosen, setChosen] = useState<Record<string, string>>(() => Object.fromEntries((current?.selectedOptions ?? []).map((option) => [option.name, option.value])))
  if (product.variants.length <= 1) return null

  const usable = product.variants.every((variant) => variant.selectedOptions.length > 0 && variant.selectedOptions.every((option) => option.name && option.value))
  if (!usable) return <ProductVariantSelect product={product} value={value} onChange={onChange} />

  const groups = new Map<string, string[]>()
  for (const variant of product.variants) {
    for (const option of variant.selectedOptions) {
      const values = groups.get(option.name) ?? []
      if (!values.includes(option.value)) values.push(option.value)
      groups.set(option.name, values)
    }
  }

  function matches(variant: StoreVariant, selection: Record<string, string>) {
    return Object.entries(selection).every(([name, optionValue]) => variant.selectedOptions.some((option) => option.name === name && option.value === optionValue))
  }

  function pick(name: string, optionValue: string) {
    const next = { ...chosen, [name]: optionValue }
    setChosen(next)
    const complete = [...groups.keys()].every((key) => next[key])
    const variant = complete ? product.variants.find((item) => matches(item, next)) : undefined
    onChange(variant?.id ?? '')
  }

  return (
    <div className="space-y-5">
      {[...groups.entries()].map(([name, values]) => {
        const others = Object.fromEntries(Object.entries(chosen).filter(([key]) => key !== name))
        const available = (optionValue: string) => product.variants.some((variant) => variant.availableForSale && matches(variant, { ...others, [name]: optionValue }))
        const label = name === 'Title' ? 'Option' : name
        return (
          <div key={name}>
            <p className="m-0 mb-2 font-serif text-lg text-ink">{label}</p>
            {values.length > 5 ? (
              <select value={chosen[name] ?? ''} onChange={(event) => pick(name, event.target.value)} aria-label={label} className="min-h-12 w-full rounded-md border border-ink/40 bg-surface px-3 text-base text-ink focus:border-ink focus:outline-none">
                <option value="">Choose {label.toLowerCase()}</option>
                {values.map((optionValue) => <option key={optionValue} value={optionValue} disabled={!available(optionValue)}>{optionValue}</option>)}
              </select>
            ) : (
              <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
                {values.map((optionValue) => (
                  <button
                    key={optionValue}
                    type="button"
                    role="radio"
                    aria-checked={chosen[name] === optionValue}
                    disabled={!available(optionValue)}
                    onClick={() => pick(name, optionValue)}
                    className={`min-h-11 min-w-12 rounded-md border px-4 text-base transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${chosen[name] === optionValue ? 'border-ink bg-surface text-ink ring-1 ring-ink' : 'border-border bg-surface/60 text-ink hover:border-ink'}`}
                  >
                    {optionValue}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
