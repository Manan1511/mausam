import express, { type Request, type Response } from 'express'
import type { Pool } from '../db/pool.js'
import type { RuntimeConfig } from '../config.js'
import { isAllowedOrigin } from '../auth/origin.js'
import { getSessionByToken } from '../auth/service.js'
import { verifyCsrfToken } from '../domain/security.js'
import { subscribeNewsletter, unsubscribeNewsletter } from './service.js'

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

async function requireMutation(request: Request, response: Response, config: RuntimeConfig, pool: Pool | null): Promise<boolean> {
  if (!isAllowedOrigin(request.get('origin'), config.publicOrigin)) {
    response.status(403).json({ error: 'The request origin is not allowed.' })
    return false
  }
  if (!pool || !config.sessionSecret) {
    response.status(503).json({ error: 'Newsletter services are not configured.' })
    return false
  }
  const token = cookieToken(request, cookieName(config))
  const session = token ? await getSessionByToken(pool, token) : null
  if (!token || !session || !verifyCsrfToken(request.get('x-csrf-token') ?? '', token, config.sessionSecret)) {
    response.status(403).json({ error: 'Your security token expired. Refresh and try again.' })
    return false
  }
  return true
}

export function createNewsletterRouter(config: RuntimeConfig, pool: Pool | null): express.Router {
  const router = express.Router()
  router.post('/subscribe', async (request, response) => {
    if (!await requireMutation(request, response, config, pool) || !pool) return
    try {
      await subscribeNewsletter(pool, config.publicOrigin, request.body?.email)
      response.status(202).json({ message: 'You’re on the list. If this address can be subscribed, a confirmation email will arrive shortly.' })
    } catch (error) {
      if (error instanceof TypeError) {
        response.status(400).json({ error: error.message })
        return
      }
      response.status(503).json({ error: 'The subscription could not be saved. Please try again later.' })
    }
  })

  router.post('/unsubscribe', async (request, response: Response) => {
    if (!await requireMutation(request, response, config, pool) || !pool) return
    try {
      const changed = await unsubscribeNewsletter(pool, request.body?.token)
      if (!changed) {
        response.status(400).json({ error: 'This unsubscribe link is invalid or has already been used.' })
        return
      }
      response.json({ message: 'You have been unsubscribed from seasonal notes.' })
    } catch {
      response.status(503).json({ error: 'Unsubscribe could not be completed. Please try again.' })
    }
  })
  return router
}
