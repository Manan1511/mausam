import express, { type Request, type Response } from 'express'
import type { Pool } from '../db/pool.js'
import type { RuntimeConfig } from '../config.js'
import { createCsrfToken, verifyCsrfToken } from '../domain/security.js'
import { isAllowedOrigin } from './origin.js'
import {
  AuthServiceError,
  authenticatePassword,
  createCustomerAccount,
  createSession,
  deleteSessionByToken,
  getSessionByToken,
  issuePasswordResetToken,
  issueVerificationForEmail,
  resetPassword,
  rotateSessionToAnonymous,
  verifyEmailToken,
  type AuthUser,
} from './service.js'
import { transferCartsToSession } from '../storefront/service.js'
import { consumePersistentRateLimit } from './rateLimitStore.js'
import type { RateLimitPolicy } from './rateLimit.js'

const COOKIE_BASE = 'mausam.sid'
const CSRF_SESSION_POLICY: RateLimitPolicy = { maxAttempts: 20, windowMs: 15 * 60_000, blockMs: 15 * 60_000 }

interface MutationContext {
  cookieToken: string
  sessionId: string
  user: AuthUser | null
}

function cookieName(config: RuntimeConfig): string {
  return config.publicOrigin.startsWith('https:') ? `__Host-${COOKIE_BASE}` : COOKIE_BASE
}

function cookieToken(request: Request, name: string): string | null {
  const cookieHeader = request.get('cookie')
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=')
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue
    return part.slice(separator + 1).trim() || null
  }
  return null
}

function setSessionCookie(response: Response, config: RuntimeConfig, token: string, expiresAt: Date): void {
  const secure = config.publicOrigin.startsWith('https:')
  const seconds = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000))
  const attributes = [
    `${cookieName(config)}=${token}`,
    'Path=/',
    `Max-Age=${seconds}`,
    'HttpOnly',
    'SameSite=Lax',
  ]
  if (secure) attributes.push('Secure')
  response.append('Set-Cookie', attributes.join('; '))
}

function clearSessionCookie(response: Response, config: RuntimeConfig): void {
  const attributes = [`${cookieName(config)}=`, 'Path=/', 'Max-Age=0', 'HttpOnly', 'SameSite=Lax']
  if (config.publicOrigin.startsWith('https:')) attributes.push('Secure')
  response.append('Set-Cookie', attributes.join('; '))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function tokenFrom(value: unknown): string {
  return isRecord(value) && typeof value.token === 'string' ? value.token : ''
}

function sendAuthError(response: Response, error: unknown): void {
  if (error instanceof AuthServiceError) {
    const message = error.code === 'rate_limited'
      ? 'Too many attempts. Please try again later.'
      : error.code === 'email_unverified'
        ? 'Verify your email before signing in.'
        : 'Email or password is incorrect.'
    response.status(error.status).json({ error: message, code: error.code })
    return
  }
  if (error instanceof TypeError) {
    response.status(400).json({ error: error.message })
    return
  }
  response.status(500).json({ error: 'The account request could not be completed.' })
}

export function createAuthRouter(config: RuntimeConfig, pool: Pool | null): express.Router {
  const router = express.Router()
  const sessionCookieName = cookieName(config)

  function requireConfigured(response: Response): boolean {
    if (!pool || !config.sessionSecret) {
      response.status(503).json({ error: 'Account services are not configured.' })
      return false
    }
    return true
  }

  async function requireMutation(request: Request, response: Response): Promise<MutationContext | null> {
    if (!isAllowedOrigin(request.get('origin'), config.publicOrigin)) {
      response.status(403).json({ error: 'The request origin is not allowed.' })
      return null
    }
    if (!requireConfigured(response)) return null

    const token = cookieToken(request, sessionCookieName)
    const session = token ? await getSessionByToken(pool!, token) : null
    const csrf = request.get('x-csrf-token') ?? ''
    if (!token || !session || !verifyCsrfToken(csrf, token, config.sessionSecret!)) {
      if (token && !session) clearSessionCookie(response, config)
      response.status(403).json({ error: 'Your security token expired. Refresh and try again.' })
      return null
    }
    return { cookieToken: token, sessionId: session.id, user: session.user }
  }

  async function startAuthenticatedSession(
    response: Response,
    context: MutationContext,
    user: Awaited<ReturnType<typeof authenticatePassword>>,
  ): Promise<void> {
    const session = await createSession(pool!, user.id, user.role)
    await transferCartsToSession(pool!, context.sessionId, session.id, user.id)
    await deleteSessionByToken(pool!, context.cookieToken)
    setSessionCookie(response, config, session.token, session.expiresAt)
    response.json({
      user: { id: user.id, email: user.email, role: user.role, emailVerified: user.emailVerified },
      csrfToken: createCsrfToken(session.token, config.sessionSecret!),
    })
  }

  router.get('/csrf', async (_request, response) => {
    if (!requireConfigured(response)) return
    try {
      const existingToken = cookieToken(_request, sessionCookieName)
      const existingSession = existingToken ? await getSessionByToken(pool!, existingToken) : null
      if (existingToken && existingSession) {
        response.json({ csrfToken: createCsrfToken(existingToken, config.sessionSecret!) })
        return
      }
      if (existingToken) clearSessionCookie(response, config)
      const clientAddress = _request.ip ?? _request.socket.remoteAddress ?? 'unknown-client'
      const allowed = await consumePersistentRateLimit(
        pool!, `csrf-session:${clientAddress}`, config.sessionSecret!, CSRF_SESSION_POLICY,
      )
      if (!allowed) {
        response.status(429).json({ error: 'Too many session requests. Try again shortly.', code: 'rate_limited' })
        return
      }
      const session = await createSession(pool!, null, null)
      setSessionCookie(response, config, session.token, session.expiresAt)
      response.json({ csrfToken: createCsrfToken(session.token, config.sessionSecret!) })
    } catch {
      response.status(503).json({ error: 'Account services are temporarily unavailable.' })
    }
  })

  router.get('/session', async (request, response) => {
    if (!requireConfigured(response)) return
    try {
      const token = cookieToken(request, sessionCookieName)
      const session = token ? await getSessionByToken(pool!, token) : null
      if (token && !session) clearSessionCookie(response, config)
      response.json({ user: session?.user ?? null })
    } catch {
      response.status(503).json({ error: 'Account services are temporarily unavailable.' })
    }
  })

  router.post('/register', async (request, response) => {
    const context = await requireMutation(request, response)
    if (!context) return
    try {
      await createCustomerAccount(
        pool!, request.body, config.publicOrigin, config.sessionSecret!,
        request.ip ?? request.socket.remoteAddress ?? 'unknown-client',
      )
      response.status(202).json({ message: 'If the address can be registered, a verification email will be sent.' })
    } catch (error) {
      sendAuthError(response, error)
    }
  })

  const login = (role: 'customer' | 'admin') => async (request: Request, response: Response) => {
    const context = await requireMutation(request, response)
    if (!context) return
    try {
      const user = await authenticatePassword(pool!, request.body, role, config.sessionSecret!)
      await startAuthenticatedSession(response, context, user)
    } catch (error) {
      sendAuthError(response, error)
    }
  }

  router.post('/login', login('customer'))
  router.post('/admin/login', login('admin'))

  router.post('/logout', async (request, response) => {
    const context = await requireMutation(request, response)
    if (!context) return
    try {
      if (!context.user) {
        response.json({ authenticated: false })
        return
      }
      const anonymousSession = await rotateSessionToAnonymous(pool!, context.sessionId, context.cookieToken)
      if (!anonymousSession) {
        response.json({ authenticated: false })
        return
      }
      setSessionCookie(response, config, anonymousSession.token, anonymousSession.expiresAt)
      response.status(200).json({ authenticated: false })
    } catch {
      response.status(503).json({ error: 'Account services are temporarily unavailable.' })
    }
  })

  router.post('/verify-email', async (request, response) => {
    if (!await requireMutation(request, response)) return
    try {
      if (!await verifyEmailToken(pool!, tokenFrom(request.body))) {
        response.status(400).json({ error: 'This verification link is invalid or expired.' })
        return
      }
      response.json({ message: 'Email verified. You can now sign in.' })
    } catch (error) {
      sendAuthError(response, error)
    }
  })

  router.post('/forgot-password', async (request, response) => {
    if (!await requireMutation(request, response)) return
    try {
      const email = isRecord(request.body) ? request.body.email : undefined
      await issuePasswordResetToken(pool!, email, config.publicOrigin, config.sessionSecret!)
      response.status(202).json({ message: 'If the address is registered, a password reset email will be sent.' })
    } catch (error) {
      sendAuthError(response, error)
    }
  })

  router.post('/reset-password', async (request, response) => {
    if (!await requireMutation(request, response)) return
    try {
      if (!isRecord(request.body) || typeof request.body.password !== 'string' ||
        !await resetPassword(pool!, tokenFrom(request.body), request.body.password)) {
        response.status(400).json({ error: 'This reset link is invalid or expired.' })
        return
      }
      response.json({ message: 'Password updated. Please sign in again.' })
    } catch (error) {
      sendAuthError(response, error)
    }
  })

  router.post('/resend-verification', async (request, response) => {
    if (!await requireMutation(request, response)) return
    try {
      const email = isRecord(request.body) ? request.body.email : undefined
      const input = typeof email === 'string' ? email.trim().toLowerCase() : ''
      const result = await issueVerificationForEmail(pool!, input, config.publicOrigin, config.sessionSecret!)
      if (result === 'rate_limited') {
        response.status(429).json({ error: 'Too many attempts. Please try again later.' })
        return
      }
      response.status(202).json({ message: 'If the address needs verification, a new email will be sent.' })
    } catch (error) {
      sendAuthError(response, error)
    }
  })

  return router
}

