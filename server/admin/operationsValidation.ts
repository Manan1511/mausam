export type AdminSettingKey = 'shipping' | 'tax' | 'contact' | 'policies'
export type FulfillmentAction = 'processing' | 'shipped' | 'delivered' | 'cancelled'

export interface FulfillmentMutation {
  action: FulfillmentAction
  trackingNumber: string | null
  trackingUrl: string | null
  reason: string | null
}

export interface RefundRestockItem {
  variantId: string
  quantity: number
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function cleanText(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== 'string') throw new TypeError(`${label} must be text.`)
  const text = value.trim()
  if (text.length > maxLength || Array.from(text).some((character) => {
    const code = character.codePointAt(0) ?? 0
    return code < 32 || code === 127
  })) throw new TypeError(`${label} is invalid.`)
  return text
}

function cleanPolicyText(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== 'string') throw new TypeError(`${label} must be text.`)
  const text = value.replace(/\r\n?/g, '\n').trim()
  if (text.length > maxLength || Array.from(text).some((character) => {
    const code = character.codePointAt(0) ?? 0
    return (code < 32 && character !== '\n') || code === 127
  })) throw new TypeError(`${label} is invalid.`)
  return text
}

function paise(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 100_000_000_000) {
    throw new TypeError(`${label} must be a non-negative INR amount in paise.`)
  }
  return value
}

function validateShipping(value: unknown) {
  if (!record(value) || typeof value.enabled !== 'boolean' || !Array.isArray(value.serviceRegions) ||
    value.serviceRegions.length !== 1 || value.serviceRegions[0] !== 'IN' ||
    !Array.isArray(value.allowedPostalCodes) || value.allowedPostalCodes.length > 500) {
    throw new TypeError('Shipping settings are invalid. Delivery is currently limited to India.')
  }
  const postalCodes = value.allowedPostalCodes.map((code) => cleanText(code, 'Allowed postal code', 6))
  if (postalCodes.some((code) => !/^[1-9][0-9]{5}$/.test(code)) || new Set(postalCodes).size !== postalCodes.length) {
    throw new TypeError('Allowed postal codes must be unique six-digit Indian PIN codes.')
  }
  const threshold = value.freeShippingThresholdPaise === null
    ? null
    : paise(value.freeShippingThresholdPaise, 'Free-shipping threshold')
  return {
    enabled: value.enabled,
    flatRatePaise: paise(value.flatRatePaise, 'Shipping rate'),
    freeShippingThresholdPaise: threshold,
    serviceRegions: ['IN'],
    allowedPostalCodes: postalCodes,
  }
}

function validateTax(value: unknown) {
  if (!record(value) || typeof value.inclusive !== 'boolean' || typeof value.rateBasisPoints !== 'number' ||
    !Number.isSafeInteger(value.rateBasisPoints) || value.rateBasisPoints < 0 || value.rateBasisPoints > 10_000) {
    throw new TypeError('Tax settings are invalid.')
  }
  return { inclusive: value.inclusive, rateBasisPoints: value.rateBasisPoints }
}

function validateContact(value: unknown) {
  if (!record(value)) throw new TypeError('Contact settings are invalid.')
  const email = cleanText(value.email ?? '', 'Contact email', 320).toLowerCase()
  const phone = cleanText(value.phone ?? '', 'Contact phone', 24)
  const whatsapp = cleanText(value.whatsapp ?? '', 'WhatsApp contact', 80)
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new TypeError('Contact email is invalid.')
  if (phone && !/^\+?[0-9 ()-]{7,24}$/.test(phone)) throw new TypeError('Contact phone is invalid.')
  if (whatsapp && !(/^\+?[0-9 ()-]{7,24}$/.test(whatsapp) || /^https:\/\/wa\.me\/[1-9][0-9]{7,14}$/.test(whatsapp))) {
    throw new TypeError('WhatsApp contact must be a phone number or an https://wa.me link.')
  }
  return { email, phone, whatsapp }
}

function validatePolicies(value: unknown) {
  if (!record(value)) throw new TypeError('Policy settings are invalid.')
  return {
    shipping: cleanPolicyText(value.shipping ?? '', 'Shipping policy', 20_000),
    returns: cleanPolicyText(value.returns ?? '', 'Returns policy', 20_000),
    privacy: cleanPolicyText(value.privacy ?? '', 'Privacy policy', 20_000),
    terms: cleanPolicyText(value.terms ?? '', 'Terms policy', 20_000),
  }
}

export function validateAdminSetting(key: string, value: unknown): unknown {
  switch (key as AdminSettingKey) {
    case 'shipping': return validateShipping(value)
    case 'tax': return validateTax(value)
    case 'contact': return validateContact(value)
    case 'policies': return validatePolicies(value)
    default: throw new TypeError('The requested admin setting is not supported.')
  }
}

export function validateFulfillmentMutation(value: unknown): FulfillmentMutation {
  if (!record(value) || !['processing', 'shipped', 'delivered', 'cancelled'].includes(String(value.action))) {
    throw new TypeError('The fulfilment action is invalid.')
  }
  const action = value.action as FulfillmentAction
  const trackingNumber = value.trackingNumber === undefined || value.trackingNumber === null
    ? null
    : cleanText(value.trackingNumber, 'Tracking number', 120) || null
  const trackingUrl = value.trackingUrl === undefined || value.trackingUrl === null || value.trackingUrl === ''
    ? null
    : cleanText(value.trackingUrl, 'Tracking URL', 512)
  if (trackingUrl) {
    let url: URL
    try { url = new URL(trackingUrl) } catch { throw new TypeError('Tracking URL must be an absolute HTTPS URL.') }
    if (url.protocol !== 'https:' || url.username || url.password) throw new TypeError('Tracking URL must be an absolute HTTPS URL.')
  }
  const reason = value.reason === undefined || value.reason === null ? null : cleanText(value.reason, 'Cancellation reason', 500)
  if (action === 'cancelled' && !reason) throw new TypeError('A cancellation reason is required.')
  if (action !== 'cancelled' && reason) throw new TypeError('A cancellation reason is only valid when cancelling an order.')
  if (action !== 'shipped' && (trackingNumber || trackingUrl)) throw new TypeError('Tracking details may only be supplied when shipping an order.')
  return { action, trackingNumber, trackingUrl, reason }
}

export function validateFulfillmentTransition(
  current: string,
  paymentStatus: string,
  action: FulfillmentAction,
  refundStatus = 'none',
): FulfillmentAction {
  if (action === current) return action
  if (action === 'processing') {
    if (current !== 'unfulfilled' || !['paid', 'partially_refunded'].includes(paymentStatus)) {
      throw new TypeError('Only orders with captured payment can move to processing.')
    }
    return action
  }
  if (action === 'shipped') {
    if (!['unfulfilled', 'processing'].includes(current) || !['paid', 'partially_refunded'].includes(paymentStatus)) {
      throw new TypeError('The fulfilment transition requires captured payment and an unfulfilled or processing order.')
    }
    return action
  }
  if (action === 'delivered') {
    if (current !== 'shipped') throw new TypeError('Only shipped orders can be marked delivered.')
    return action
  }
  if (!['unfulfilled', 'processing'].includes(current)) {
    throw new TypeError('Only unfulfilled or processing orders can be cancelled.')
  }
  if (!['failed', 'paid', 'partially_refunded', 'refunded'].includes(paymentStatus)) {
    throw new TypeError('Resolve payment status before cancelling this order.')
  }
  if (['paid', 'partially_refunded', 'refunded'].includes(paymentStatus) && refundStatus !== 'refunded') {
    throw new TypeError('Initiate and confirm a full refund before cancelling a paid order.')
  }
  return action
}

export function validateRefundRestock(value: unknown): RefundRestockItem[] {
  if (!record(value) || !Array.isArray(value.items) || value.items.length < 1 || value.items.length > 20) {
    throw new TypeError('Choose at least one item to restock.')
  }
  const items = value.items.map((item): RefundRestockItem => {
    if (!record(item) || typeof item.variantId !== 'string' ||
      !/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(item.variantId) ||
      typeof item.quantity !== 'number' || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 1_000_000) {
      throw new TypeError('Refund restock item details are invalid.')
    }
    return { variantId: item.variantId, quantity: item.quantity }
  })
  if (new Set(items.map((item) => item.variantId)).size !== items.length) {
    throw new TypeError('Refund restock variant IDs must be unique.')
  }
  return items
}
