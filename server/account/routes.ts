import express, { type Request, type Response } from 'express'
import type { Pool } from '../db/pool.js'
import type { RuntimeConfig } from '../config.js'
import { verifyCsrfToken } from '../domain/security.js'
import { getSessionByToken } from '../auth/service.js'
import { isAllowedOrigin } from '../auth/origin.js'
import { claimHistoricalGuestOrders, createAddress, deleteAddress, listAddresses, listCustomerOrders, readGuestOrder, updateAddress } from './service.js'

function cookieName(config: RuntimeConfig): string {
  return config.publicOrigin.startsWith('https:') ? '__Host-mausam.sid' : 'mausam.sid'
}

function readCookie(request: Request, name: string): string | null {
  for (const part of (request.get('cookie') ?? '').split(';')) {
    const separator = part.indexOf('=')
    if (separator >= 0 && part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim() || null
  }
  return null
}

async function currentCustomer(request: Request, config: RuntimeConfig, pool: Pool) {
  const token = readCookie(request, cookieName(config))
  const session = token ? await getSessionByToken(pool, token) : null
  if (session?.user?.role !== 'customer') return null
  return { token: token!, user: session.user }
}

async function requireCustomerMutation(
  request: Request,
  response: Response,
  config: RuntimeConfig,
  pool: Pool | null,
) {
  if (!isAllowedOrigin(request.get('origin'), config.publicOrigin)) {
    response.status(403).json({ error: 'The request origin is not allowed.' })
    return null
  }
  if (!pool || !config.sessionSecret) {
    response.status(503).json({ error: 'Account services are not configured.' })
    return null
  }
  const customer = await currentCustomer(request, config, pool)
  if (!customer) {
    response.status(401).json({ error: 'Sign in with a customer account.' })
    return null
  }
  if (!customer.user.emailVerified) {
    response.status(403).json({ error: 'Verify your email to manage your account.' })
    return null
  }
  if (!verifyCsrfToken(request.get('x-csrf-token') ?? '', customer.token, config.sessionSecret)) {
    response.status(403).json({ error: 'Your security token expired. Refresh and try again.' })
    return null
  }
  return customer
}

function sendAddressError(response: Response, error: unknown) {
  if (error instanceof TypeError) {
    response.status(400).json({ error: error.message })
    return
  }
  response.status(503).json({ error: 'The account request could not be completed.' })
}

export function createAccountRouter(config: RuntimeConfig, pool: Pool | null): express.Router {
  const router = express.Router()

  router.get('/addresses', async (request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'Account services are not configured.' })
      return
    }
    try {
      const customer = await currentCustomer(request, config, pool)
      if (!customer || !customer.user.emailVerified) {
        response.status(401).json({ error: 'Sign in with a verified customer account.' })
        return
      }
      response.json({ addresses: await listAddresses(pool, customer.user.id) })
    } catch {
      response.status(503).json({ error: 'Saved addresses could not be loaded.' })
    }
  })

  router.post('/addresses', async (request, response) => {
    const customer = await requireCustomerMutation(request, response, config, pool)
    if (!customer || !pool) return
    try {
      response.status(201).json({ address: await createAddress(pool, customer.user.id, request.body) })
    } catch (error) {
      sendAddressError(response, error)
    }
  })

  router.patch('/addresses/:addressId', async (request, response) => {
    const customer = await requireCustomerMutation(request, response, config, pool)
    if (!customer || !pool) return
    try {
      const address = await updateAddress(pool, customer.user.id, request.params.addressId ?? '', request.body)
      if (!address) {
        response.status(404).json({ error: 'The saved address was not found.' })
        return
      }
      response.json({ address })
    } catch (error) {
      sendAddressError(response, error)
    }
  })

  router.delete('/addresses/:addressId', async (request, response) => {
    const customer = await requireCustomerMutation(request, response, config, pool)
    if (!customer || !pool) return
    try {
      const deleted = await deleteAddress(pool, customer.user.id, request.params.addressId ?? '')
      if (!deleted) {
        response.status(404).json({ error: 'The saved address was not found.' })
        return
      }
      response.status(204).end()
    } catch {
      response.status(503).json({ error: 'The saved address could not be deleted.' })
    }
  })

  router.get('/orders', async (request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'Account services are not configured.' })
      return
    }
    try {
      const customer = await currentCustomer(request, config, pool)
      if (!customer || !customer.user.emailVerified) {
        response.status(401).json({ error: 'Sign in with a verified customer account.' })
        return
      }
      response.json({ orders: await listCustomerOrders(pool, customer.user.id) })
    } catch {
      response.status(503).json({ error: 'Order history could not be loaded.' })
    }
  })

  router.get('/orders/guest/:token', async (request, response) => {
    if (!pool) {
      response.status(503).json({ error: 'Account services are not configured.' })
      return
    }
    try {
      const order = await readGuestOrder(pool, request.params.token ?? '')
      if (!order) {
        response.status(404).json({ error: 'This order link is invalid or has expired.' })
        return
      }
      response.json({ order })
    } catch {
      response.status(503).json({ error: 'Order status could not be loaded.' })
    }
  })

  router.post('/orders/claim-guest-history', async (request, response) => {
    const customer = await requireCustomerMutation(request, response, config, pool)
    if (!customer || !pool) return
    try {
      const claimed = await claimHistoricalGuestOrders(pool, customer.user.id, customer.user.email)
      response.json({ claimed })
    } catch {
      response.status(503).json({ error: 'Previous guest orders could not be linked.' })
    }
  })

  return router
}
