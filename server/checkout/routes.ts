import express, { type Request, type Response } from 'express'
import type { Pool } from '../db/pool.js'
import type { RuntimeConfig } from '../config.js'
import { isAllowedOrigin } from '../auth/origin.js'
import { getSessionByToken } from '../auth/service.js'
import { consumePersistentRateLimit } from '../auth/rateLimitStore.js'
import type { RateLimitPolicy } from '../auth/rateLimit.js'
import { verifyCsrfToken, verifyRazorpayPaymentSignature } from '../domain/security.js'
import { CheckoutError, ensureRazorpayOrder, isExistingOrderSafeToRetry, prepareCheckout, queuePaymentReconciliation, quoteCheckout, readAttemptForSession, validateCheckoutDetails } from './service.js'
import { reconcileOwnedAttempt, reconcilePayment } from './reconcile.js'
import { RazorpayClient } from './razorpay.js'

function cookieName(config: RuntimeConfig): string {
  return config.publicOrigin.startsWith('https:') ? '__Host-mausam.sid' : 'mausam.sid'
}

function cookieToken(request: Request, name: string): string | null {
  for (const part of (request.get('cookie') ?? '').split(';')) {
    const separator = part.indexOf('=')
    if (separator >= 0 && part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim() || null
  }
  return null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const CHECKOUT_POLICIES: Record<'quote' | 'order' | 'verify' | 'status', RateLimitPolicy> = {
  quote: { maxAttempts: 40, windowMs: 15 * 60_000, blockMs: 60_000 },
  order: { maxAttempts: 8, windowMs: 15 * 60_000, blockMs: 15 * 60_000 },
  verify: { maxAttempts: 20, windowMs: 15 * 60_000, blockMs: 5 * 60_000 },
  status: { maxAttempts: 90, windowMs: 15 * 60_000, blockMs: 60_000 },
}

async function isCheckoutRateLimited(
  pool: Pool,
  session: NonNullable<Awaited<ReturnType<typeof getSessionByToken>>>,
  action: keyof typeof CHECKOUT_POLICIES,
  secret: string,
): Promise<boolean> {
  const buckets = [`checkout:${action}:session:${session.id}`]
  if (session.user) buckets.push(`checkout:${action}:user:${session.user.id}`)
  for (const bucket of buckets) {
    if (!await consumePersistentRateLimit(pool, bucket, secret, CHECKOUT_POLICIES[action])) return true
  }
  return false
}

function sendCheckoutRateLimit(response: Response, action: keyof typeof CHECKOUT_POLICIES): void {
  response.setHeader('Retry-After', String(Math.ceil(CHECKOUT_POLICIES[action].blockMs / 1000)))
  response.status(429).json({ error: 'Too many checkout requests. Please wait a moment and try again.' })
}

function checkoutError(response: Response, error: unknown): void {
  if (error instanceof CheckoutError) {
    response.status(error.status).json({
      error: error.message,
      code: error.code,
      ...(error.quote ? { quote: error.quote } : {}),
    })
    return
  }
  if (error instanceof TypeError) {
    response.status(400).json({ error: error.message })
    return
  }
  response.status(503).json({ error: 'Checkout could not be completed. Check your payment status before trying again.' })
}

export function createCheckoutRouter(config: RuntimeConfig, pool: Pool | null): express.Router {
  const router = express.Router()

  async function sessionForRead(request: Request) {
    if (!pool) return null
    const token = cookieToken(request, cookieName(config))
    return token ? getSessionByToken(pool, token) : null
  }

  async function requireMutation(request: Request, response: Response) {
    if (!isAllowedOrigin(request.get('origin'), config.publicOrigin)) {
      response.status(403).json({ error: 'The request origin is not allowed.' })
      return null
    }
    if (!pool || !config.sessionSecret) {
      response.status(503).json({ error: 'Checkout services are not configured.' })
      return null
    }
    const token = cookieToken(request, cookieName(config))
    const session = token ? await getSessionByToken(pool, token) : null
    if (!token || !session || !verifyCsrfToken(request.get('x-csrf-token') ?? '', token, config.sessionSecret)) {
      response.status(403).json({ error: 'Your security token expired. Refresh and try again.' })
      return null
    }
    return session
  }

  router.post('/quote', async (request, response) => {
    const session = await requireMutation(request, response)
    if (!session || !pool) return
    if (await isCheckoutRateLimited(pool, session, 'quote', config.sessionSecret!)) {
      sendCheckoutRateLimit(response, 'quote')
      return
    }
    try {
      const quote = await quoteCheckout(pool, { id: session.id, user: session.user }, request.body)
      response.json({ quote })
    } catch (error) {
      checkoutError(response, error)
    }
  })

  router.post('/orders', async (request, response) => {
    const session = await requireMutation(request, response)
    if (!session || !pool) return
    if (await isCheckoutRateLimited(pool, session, 'order', config.sessionSecret!)) {
      sendCheckoutRateLimit(response, 'order')
      return
    }
    if (config.mode === 'preview') {
      response.status(409).json({ error: 'Checkout is disabled in preview mode.' })
      return
    }
    if (!config.razorpay) {
      response.status(503).json({ error: 'Razorpay checkout is not configured.' })
      return
    }
    try {
      const details = validateCheckoutDetails(request.body)
      const prepared = await prepareCheckout(pool, { id: session.id, user: session.user }, request.body)
      const client = new RazorpayClient(config.razorpay.keyId, config.razorpay.keySecret)
      const provider = await ensureRazorpayOrder(pool, client, prepared.attempt)
      if (!prepared.attempt.createdNow && provider.orderId && provider.status === 'pending') {
        let retryable = false
        try { retryable = await isExistingOrderSafeToRetry(client, prepared.attempt) } catch {
          response.status(503).json({ error: 'Razorpay could not confirm the earlier payment status. Please check again shortly.' })
          return
        }
        if (!retryable) {
          await queuePaymentReconciliation(pool, prepared.attempt.attemptId, 'Checking an existing payment before retry.')
          response.status(409).json({ error: 'Your earlier payment is still being checked. Please check its status before trying again.', code: 'attempt_in_progress' })
          return
        }
      }
      const order = await readAttemptForSession(pool, { id: session.id, user: session.user }, prepared.attempt.attemptId)
      if (!provider.orderId || provider.status !== 'pending') {
        response.status(202).json({
          attemptId: order.attempt.attemptId,
          orderNumber: order.orderNumber,
          status: provider.status,
          paymentStatus: order.paymentStatus,
          reservationExpiresAt: order.attempt.expiresAt,
        })
        return
      }
      response.status(prepared.attempt.createdNow ? 201 : 200).json({
        attemptId: order.attempt.attemptId,
        orderNumber: order.orderNumber,
        status: 'pending',
        keyId: config.razorpay.keyId,
        razorpayOrderId: provider.orderId,
        amountPaise: order.attempt.amountPaise,
        currency: 'INR',
        email: session.user?.emailVerified ? session.user.email : details.email,
        phone: details.phone,
        reservationExpiresAt: order.attempt.expiresAt,
      })
    } catch (error) {
      checkoutError(response, error)
    }
  })

  router.post('/verify', async (request, response) => {
    const session = await requireMutation(request, response)
    if (!session || !pool) return
    if (await isCheckoutRateLimited(pool, session, 'verify', config.sessionSecret!)) {
      sendCheckoutRateLimit(response, 'verify')
      return
    }
    if (!config.razorpay || !isRecord(request.body)) {
      response.status(503).json({ error: 'Payment verification is not configured.' })
      return
    }
    const attemptId = typeof request.body.attemptId === 'string' ? request.body.attemptId : ''
    const paymentId = typeof request.body.razorpayPaymentId === 'string' ? request.body.razorpayPaymentId : ''
    const orderId = typeof request.body.razorpayOrderId === 'string' ? request.body.razorpayOrderId : ''
    const signature = typeof request.body.razorpaySignature === 'string' ? request.body.razorpaySignature : ''
    try {
      const owned = await readAttemptForSession(pool, { id: session.id, user: session.user }, attemptId)
      if (owned.attempt.razorpayOrderId !== orderId ||
        !verifyRazorpayPaymentSignature(orderId, paymentId, signature, config.razorpay.keySecret)) {
        response.status(400).json({ error: 'The payment confirmation could not be verified.' })
        return
      }
      const result = await reconcilePayment(
        pool,
        new RazorpayClient(config.razorpay.keyId, config.razorpay.keySecret),
        attemptId,
        paymentId,
        config.publicOrigin,
      )
      const updated = await readAttemptForSession(pool, { id: session.id, user: session.user }, attemptId)
      const status = result === 'processing' || result === 'authorized' ? 202 : 200
      response.status(status).json({
        status: result,
        orderNumber: updated.orderNumber,
        paymentStatus: updated.paymentStatus,
        fulfillmentStatus: updated.fulfillmentStatus,
      })
    } catch (error) {
      checkoutError(response, error)
    }
  })

  router.get('/attempts/:attemptId', async (request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'Checkout services are not configured.' })
      return
    }
    try {
      const session = await sessionForRead(request)
      if (!session) {
        response.status(404).json({ error: 'The checkout could not be found.' })
        return
      }
      if (!config.sessionSecret || await isCheckoutRateLimited(pool, session, 'status', config.sessionSecret)) {
        sendCheckoutRateLimit(response, 'status')
        return
      }
      let attempt = await readAttemptForSession(pool, { id: session.id, user: session.user }, request.params.attemptId ?? '')
      if (config.razorpay && ['creating', 'uncertain', 'reconciliation_required'].includes(attempt.attempt.status)) {
        attempt = await reconcileOwnedAttempt(
          pool,
          new RazorpayClient(config.razorpay.keyId, config.razorpay.keySecret),
          { id: session.id, user: session.user },
          attempt.attempt.attemptId,
          config.publicOrigin,
        )
      }
      const processing = ['creating', 'authorized', 'uncertain', 'reconciliation_required'].includes(attempt.attempt.status)
      response.status(processing ? 202 : 200).json({
        attemptId: attempt.attempt.attemptId,
        status: attempt.attempt.status,
        razorpayOrderId: attempt.attempt.razorpayOrderId,
        keyId: config.razorpay?.keyId ?? null,
        amountPaise: attempt.attempt.amountPaise,
        currency: 'INR',
        orderNumber: attempt.orderNumber,
        paymentStatus: attempt.paymentStatus,
        fulfillmentStatus: attempt.fulfillmentStatus,
        email: attempt.email,
      })
    } catch (error) {
      checkoutError(response, error)
    }
  })

  return router
}
