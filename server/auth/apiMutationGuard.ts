import type { RequestHandler } from 'express'
import type { RuntimeConfig } from '../config.js'
import { verifyCsrfToken } from '../domain/security.js'
import { isAllowedOrigin } from './origin.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function sessionCookieName(config: RuntimeConfig): string {
  return config.publicOrigin.startsWith('https:') ? '__Host-mausam.sid' : 'mausam.sid'
}

function readCookie(request: Parameters<RequestHandler>[0], name: string): string | null {
  for (const part of (request.get('cookie') ?? '').split(';')) {
    const separator = part.indexOf('=')
    if (separator >= 0 && part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim() || null
  }
  return null
}

function usesBearerOrProviderSignature(pathname: string): boolean {
  return pathname === '/api/webhooks/razorpay' || pathname === '/api/internal/jobs' ||
    pathname.startsWith('/api/internal/jobs/')
}

/** Adds a default same-origin and signed-CSRF boundary to every browser API mutation. */
export function createApiMutationGuard(config: RuntimeConfig): RequestHandler {
  return (request, response, next) => {
    if (SAFE_METHODS.has(request.method.toUpperCase())) {
      next()
      return
    }

    const pathname = request.originalUrl.split('?', 1)[0] ?? ''
    if (usesBearerOrProviderSignature(pathname)) {
      next()
      return
    }

    if (!isAllowedOrigin(request.get('origin'), config.publicOrigin)) {
      response.status(403).json({ error: 'The request origin is not allowed.' })
      return
    }

    // Unconfigured preview mode has no stateful services; its routes return their own 503.
    if (!config.sessionSecret) {
      next()
      return
    }

    const token = readCookie(request, sessionCookieName(config))
    if (!token || !verifyCsrfToken(request.get('x-csrf-token') ?? '', token, config.sessionSecret)) {
      response.status(403).json({ error: 'Your security token expired. Refresh and try again.' })
      return
    }

    next()
  }
}
