import express, { type Request, type Response } from 'express'
import type { Pool } from '../db/pool.js'
import type { RuntimeConfig } from '../config.js'
import { verifyCsrfToken } from '../domain/security.js'
import { getSessionByToken } from '../auth/service.js'
import { isAllowedOrigin } from '../auth/origin.js'
import { logSafeServerError } from '../errorLogging.js'
import { StorefrontError, listCatalog, listShopPage, mutateCart, readHomepage, readPublicContact, readPublicSettings, type CartMutation } from './service.js'

function sessionCookieName(config: RuntimeConfig): string {
  return config.publicOrigin.startsWith('https:') ? '__Host-mausam.sid' : 'mausam.sid'
}

function readCookie(request: Request, name: string): string | null {
  for (const part of (request.get('cookie') ?? '').split(';')) {
    const separator = part.indexOf('=')
    if (separator >= 0 && part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim() || null
  }
  return null
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseCartMutation(value: unknown): CartMutation | null {
  if (!record(value) || typeof value.action !== 'string') return null
  const cartId = typeof value.cartId === 'string' && value.cartId.length <= 64 ? value.cartId : undefined
  if (value.action === 'read' || value.action === 'create') return { action: value.action, ...(cartId ? { cartId } : {}) }
  if (value.action === 'add' && typeof value.variantId === 'string' && Number.isInteger(value.quantity)) {
    return { action: 'add', ...(cartId ? { cartId } : {}), variantId: value.variantId, quantity: Number(value.quantity) }
  }
  if (value.action === 'update' && cartId && typeof value.lineId === 'string' && Number.isInteger(value.quantity)) {
    return { action: 'update', cartId, lineId: value.lineId, quantity: Number(value.quantity) }
  }
  if (value.action === 'remove' && cartId && typeof value.lineId === 'string') {
    return { action: 'remove', cartId, lineId: value.lineId }
  }
  return null
}

function sendStorefrontError(response: Response, error: unknown): void {
  if (error instanceof StorefrontError) {
    response.status(error.status).json({ error: error.message, code: error.code })
    return
  }
  logSafeServerError('storefront.request', error)
  response.status(500).json({ error: 'The storefront request could not be completed.' })
}

export function createStorefrontRouter(config: RuntimeConfig, pool: Pool | null): express.Router {
  const router = express.Router()

  router.get('/catalog', async (request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'The product catalog is not configured.' })
      return
    }
    try {
      const handle = typeof request.query.handle === 'string' ? request.query.handle : undefined
      if (handle !== undefined && (!handle || handle.length > 180)) { response.status(400).json({ error: 'Invalid product handle.' }); return }
      const result = await listCatalog(pool, { after: request.query.after?.toString() || null, handle, featuredOnly: request.query.featured === '1' })
      response.json(result)
    } catch (error) {
      sendStorefrontError(response, error)
    }
  })

  router.get('/shop', async (request, response) => {
    if (!pool) { response.status(503).json({ error: 'The product catalog is not configured.' }); return }
    try {
      const scalar = (name: string, fallback: string) => typeof request.query[name] === 'string' ? request.query[name] as string : fallback
      response.json(await listShopPage(pool, { category: scalar('category', 'all'), search: scalar('search', '').trim(), sort: scalar('sort', 'featured'), page: Number(scalar('page', '0')) }))
    } catch (error) { sendStorefrontError(response, error) }
  })

  router.get('/homepage', async (_request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'Store content is not configured.' })
      return
    }
    try {
      response.json({ content: await readHomepage(pool) })
    } catch (error) {
      sendStorefrontError(response, error)
    }
  })

  router.get('/contact', async (_request, response) => {
    if (!pool) { response.status(503).json({ error: 'Store settings are not configured.' }); return }
    try { response.json({ contact: await readPublicContact(pool) }) } catch (error) { sendStorefrontError(response, error) }
  })

  router.get('/settings', async (_request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'Store settings are not configured.' })
      return
    }
    try {
      response.json({ settings: await readPublicSettings(pool) })
    } catch (error) {
      sendStorefrontError(response, error)
    }
  })

  router.post('/cart', async (request, response) => {
    if (!isAllowedOrigin(request.get('origin'), config.publicOrigin)) {
      response.status(403).json({ error: 'The request origin is not allowed.' })
      return
    }
    if (!pool || !config.sessionSecret) {
      response.status(503).json({ error: 'Cart services are not configured.' })
      return
    }

    const token = readCookie(request, sessionCookieName(config))
    const session = token ? await getSessionByToken(pool, token) : null
    if (!token || !session || !verifyCsrfToken(request.get('x-csrf-token') ?? '', token, config.sessionSecret)) {
      response.status(403).json({ error: 'Your security token expired. Refresh and try again.' })
      return
    }
    const operation = parseCartMutation(request.body)
    if (!operation) {
      response.status(400).json({ error: 'The bag update is invalid.' })
      return
    }

    try {
      const cart = await mutateCart(pool, { id: session.id, userId: session.user?.id ?? null }, operation)
      response.json({ cart })
    } catch (error) {
      sendStorefrontError(response, error)
    }
  })

  return router
}
