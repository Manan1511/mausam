import { createHash } from 'node:crypto'
import { calculateSubtotal } from '../domain/money.js'

export interface ShippingTaxSettings {
  enabled: boolean
  flatRatePaise: number
  freeShippingThresholdPaise: number | null
  taxInclusive: boolean
  taxRateBasisPoints: number
}

export interface QuoteLineInput {
  variantId: string
  quantity: number
  unitPricePaise: number
}

export interface QuoteFingerprintInput {
  cartRevision: number
  postalCode: string
  state?: string
  lines: QuoteLineInput[]
  totals: { subtotalPaise: number; shippingPaise: number; taxPaise: number; totalPaise: number }
}

export function calculateQuoteTotals(subtotalPaise: number, settings: ShippingTaxSettings) {
  if (!Number.isSafeInteger(subtotalPaise) || subtotalPaise < 0 ||
    !Number.isSafeInteger(settings.flatRatePaise) || settings.flatRatePaise < 0 ||
    (settings.freeShippingThresholdPaise !== null &&
      (!Number.isSafeInteger(settings.freeShippingThresholdPaise) || settings.freeShippingThresholdPaise < 0)) ||
    !Number.isSafeInteger(settings.taxRateBasisPoints) || settings.taxRateBasisPoints < 0 || settings.taxRateBasisPoints > 10_000) {
    throw new TypeError('Shipping and tax settings are invalid.')
  }
  const shippingPaise = !settings.enabled ||
    (settings.freeShippingThresholdPaise !== null && subtotalPaise >= settings.freeShippingThresholdPaise)
    ? 0
    : settings.flatRatePaise
  const taxablePaise = subtotalPaise + shippingPaise
  if (!Number.isSafeInteger(taxablePaise)) throw new RangeError('Checkout total exceeds the supported INR range.')
  const denominator = settings.taxInclusive ? 10_000 + settings.taxRateBasisPoints : 10_000
  const taxPaise = Math.round(taxablePaise * settings.taxRateBasisPoints / denominator)
  const totalPaise = settings.taxInclusive ? taxablePaise : taxablePaise + taxPaise
  if (!Number.isSafeInteger(taxPaise) || !Number.isSafeInteger(totalPaise)) {
    throw new RangeError('Checkout total exceeds the supported INR range.')
  }
  return { subtotalPaise, shippingPaise, taxPaise, totalPaise }
}

export function fingerprintQuote(input: QuoteFingerprintInput): string {
  if (!Number.isSafeInteger(input.cartRevision) || input.cartRevision < 0 || !/^\d{6}$/.test(input.postalCode)) {
    throw new TypeError('The checkout quote details are invalid.')
  }
  const lines = [...input.lines]
    .map((line) => {
      if (!line.variantId || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > 99 ||
        !Number.isSafeInteger(line.unitPricePaise) || line.unitPricePaise < 1) {
        throw new TypeError('A checkout quote item is invalid.')
      }
      return { variantId: line.variantId, quantity: line.quantity, unitPricePaise: line.unitPricePaise }
    })
    .sort((left, right) => left.variantId.localeCompare(right.variantId))
  const subtotalPaise = calculateSubtotal(lines)
  if (subtotalPaise !== input.totals.subtotalPaise) throw new TypeError('The checkout quote subtotal is inconsistent.')
  const canonical = JSON.stringify({
    cartRevision: input.cartRevision,
    postalCode: input.postalCode,
    state: input.state?.trim().toLowerCase() ?? '',
    lines,
    totals: input.totals,
  })
  return createHash('sha256').update(canonical).digest('hex')
}
