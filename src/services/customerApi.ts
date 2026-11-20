import { apiClient } from './apiClient'
import type { CheckoutAddress } from './checkoutApi'

export interface CustomerSession {
  user: { id: string; email: string; role: 'customer' | 'admin'; emailVerified: boolean } | null
}

export interface CustomerAddress extends CheckoutAddress {
  id: string
}

export interface CustomerOrder {
  id: string
  orderNumber: string
  currency: string
  total: string
  paymentStatus: string
  refundStatus: string
  fulfillmentStatus: string
  trackingNumber: string | null
  trackingUrl: string | null
  createdAt: string
  items: Array<{
    title: string
    variantTitle: string
    quantity: number
    unitPrice: string
    imageUrl: string | null
  }>
}

interface RequestTransport {
  request<T>(path: string, init?: RequestInit): Promise<T>
}

export function createCustomerApi(transport: RequestTransport = apiClient) {
  return {
    session: () => transport.request<CustomerSession>('/api/auth/session'),
    register: (email: string, password: string) => transport.request<{ message: string }>('/api/auth/register', {
      method: 'POST', body: JSON.stringify({ email, password }),
    }),
    login: (email: string, password: string) => transport.request<{ user: NonNullable<CustomerSession['user']> }>('/api/auth/login', {
      method: 'POST', body: JSON.stringify({ email, password }),
    }),
    logout: () => transport.request<{ authenticated: false }>('/api/auth/logout', { method: 'POST' }),
    verifyEmail: (token: string) => transport.request<{ message: string }>('/api/auth/verify-email', {
      method: 'POST', body: JSON.stringify({ token }),
    }),
    resendVerification: (email: string) => transport.request<{ message: string }>('/api/auth/resend-verification', {
      method: 'POST', body: JSON.stringify({ email }),
    }),
    forgotPassword: (email: string) => transport.request<{ message: string }>('/api/auth/forgot-password', {
      method: 'POST', body: JSON.stringify({ email }),
    }),
    resetPassword: (token: string, password: string) => transport.request<{ message: string }>('/api/auth/reset-password', {
      method: 'POST', body: JSON.stringify({ token, password }),
    }),
    addresses: async () => (await transport.request<{ addresses: CustomerAddress[] }>('/api/account/addresses')).addresses,
    createAddress: async (address: Omit<CustomerAddress, 'id'>) => (await transport.request<{ address: CustomerAddress }>('/api/account/addresses', {
      method: 'POST', body: JSON.stringify(address),
    })).address,
    updateAddress: async (id: string, address: Omit<CustomerAddress, 'id'>) => (await transport.request<{ address: CustomerAddress }>(`/api/account/addresses/${encodeURIComponent(id)}`, {
      method: 'PATCH', body: JSON.stringify(address),
    })).address,
    deleteAddress: (id: string) => transport.request<void>(`/api/account/addresses/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    orders: async () => (await transport.request<{ orders: CustomerOrder[] }>('/api/account/orders')).orders,
    guestOrder: async (token: string) => (await transport.request<{ order: CustomerOrder }>(
      `/api/account/orders/guest/${encodeURIComponent(token)}`,
    )).order,
    claimGuestHistory: async () => (await transport.request<{ claimed: number }>('/api/account/orders/claim-guest-history', {
      method: 'POST', body: JSON.stringify({}),
    })).claimed,
  }
}

export const customerApi = createCustomerApi()
