import { apiClient } from './apiClient'

interface RequestTransport {
  request<T>(path: string, init?: RequestInit): Promise<T>
}

export function createNewsletterApi(transport: RequestTransport = apiClient) {
  return {
    subscribe: (email: string) => transport.request<{ message: string }>('/api/newsletter/subscribe', {
      method: 'POST', body: JSON.stringify({ email }),
    }),
    unsubscribe: (token: string) => transport.request<{ message: string }>('/api/newsletter/unsubscribe', {
      method: 'POST', body: JSON.stringify({ token }),
    }),
  }
}

export const newsletterApi = createNewsletterApi()
