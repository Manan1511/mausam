export class ApiClientError extends Error {
  readonly status: number
  readonly payload: unknown

  constructor(message: string, status: number, payload: unknown = null) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.payload = payload
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function createApiClient(fetcher: typeof fetch = fetch) {
  let csrfToken: string | null = null
  let csrfPending: Promise<string> | null = null

  async function readCsrfToken(): Promise<string> {
    if (csrfToken) return csrfToken
    if (!csrfPending) {
      csrfPending = fetcher('/api/auth/csrf', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { accept: 'application/json' },
      }).then(async (response) => {
        let payload: unknown
        try { payload = await response.json() } catch {
          throw new ApiClientError('The security token response was invalid.', response.status)
        }
        if (!response.ok || !isRecord(payload) || typeof payload.csrfToken !== 'string' || !payload.csrfToken) {
          throw new ApiClientError('The security token could not be loaded.', response.status)
        }
        csrfToken = payload.csrfToken
        return csrfToken
      }).finally(() => { csrfPending = null })
    }
    return csrfPending
  }

  return {
    async request<T>(path: string, init: RequestInit = {}): Promise<T> {
      const method = (init.method ?? 'GET').toUpperCase()
      const headers = new Headers(init.headers)
      headers.set('accept', 'application/json')
      if (init.body !== undefined) headers.set('content-type', 'application/json')
      if (method !== 'GET' && method !== 'HEAD' && path !== '/api/auth/csrf') {
        headers.set('x-csrf-token', await readCsrfToken())
      }

      let response: Response
      try {
        response = await fetcher(path, { ...init, method, headers, credentials: 'same-origin', cache: 'no-store' })
      } catch {
        throw new ApiClientError('The service is unavailable. Please try again.', 0)
      }
      if (response.status === 204) return undefined as T

      let payload: unknown
      try { payload = await response.json() } catch {
        throw new ApiClientError('The service returned an invalid response.', response.status)
      }
      if (!response.ok) {
        if (response.status === 403) csrfToken = null
        const message = isRecord(payload) && typeof payload.error === 'string'
          ? payload.error
          : 'The request could not be completed.'
        throw new ApiClientError(message, response.status, payload)
      }
      return payload as T
    },
    clearCsrfToken() {
      csrfToken = null
    },
  }
}

export const apiClient = createApiClient()
