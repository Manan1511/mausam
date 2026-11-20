import { apiClient } from './apiClient'

export interface CheckoutAddress {
  recipientName: string
  phone: string
  line1: string
  line2: string
  city: string
  state: string
  postalCode: string
  countryCode: 'IN'
  isDefault: boolean
}

export interface CheckoutDetails {
  email: string
  phone: string
  address: CheckoutAddress
}

export interface CheckoutQuote {
  cartId: string
  cartRevision: number
  fingerprint: string
  currency: 'INR'
  items: Array<{
    variantId: string
    title: string
    variantTitle: string
    quantity: number
    unitPrice: string
    lineTotal: string
    imageUrl: string | null
  }>
  subtotal: string
  shipping: string
  tax: string
  total: string
  address: CheckoutAddress
}

export interface CheckoutAttempt {
  attemptId: string
  orderNumber: string
  status: string
  paymentStatus: string
  fulfillmentStatus?: string
  keyId?: string | null
  razorpayOrderId?: string | null
  amountPaise?: number
  currency?: 'INR'
  email?: string
  phone?: string
  reservationExpiresAt?: string
}

interface RequestTransport {
  request<T>(path: string, init?: RequestInit): Promise<T>
}

export function createCheckoutApi(transport: RequestTransport = apiClient) {
  return {
    quote(details: CheckoutDetails, cartId: string): Promise<{ quote: CheckoutQuote }> {
      return transport.request('/api/checkout/quote', {
        method: 'POST',
        body: JSON.stringify({ ...details, cartId }),
      })
    },
    createOrder(details: CheckoutDetails, cartId: string, quoteFingerprint: string): Promise<CheckoutAttempt> {
      return transport.request('/api/checkout/orders', {
        method: 'POST',
        body: JSON.stringify({ ...details, cartId, quoteFingerprint }),
      })
    },
    verify(input: {
      attemptId: string
      razorpayOrderId: string
      razorpayPaymentId: string
      razorpaySignature: string
    }): Promise<CheckoutAttempt> {
      return transport.request('/api/checkout/verify', {
        method: 'POST',
        body: JSON.stringify(input),
      })
    },
    attempt(attemptId: string): Promise<CheckoutAttempt> {
      return transport.request(`/api/checkout/attempts/${encodeURIComponent(attemptId)}`)
    },
  }
}

export const checkoutApi = createCheckoutApi()
