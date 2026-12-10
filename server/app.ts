import express, { type Application, type ErrorRequestHandler } from 'express'
import helmet from 'helmet'
import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import type { Pool } from './db/pool.js'
import type { RuntimeConfig } from './config.js'
import { createAuthRouter } from './auth/routes.js'
import { createAdminRouter } from './admin/routes.js'
import { createAccountRouter } from './account/routes.js'
import { createCheckoutRouter } from './checkout/routes.js'
import { createRazorpayWebhookHandler } from './checkout/webhook.js'
import { createStorefrontRouter } from './storefront/routes.js'
import { listCatalog } from './storefront/service.js'
import { createInternalJobsRouter } from './jobs/routes.js'
import type { QueueBatchResult } from './jobs/runner.js'
import { createNewsletterRouter } from './newsletter/routes.js'
import { validateStorageObjectKey } from './media/objectStorage.js'
import { createApiMutationGuard } from './auth/apiMutationGuard.js'
import { extractInlineJsonLdHashes } from './securityHeaders.js'

interface AppDependencies {
  config: RuntimeConfig
  pool: Pool | null
  clientDirectory?: string
  runJobs?: ((maxItems?: number) => Promise<QueueBatchResult>) | null
}

export function createApp({ config, pool, clientDirectory = path.resolve(process.cwd(), 'dist/client'), runJobs = null }: AppDependencies): Application {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', config.trustProxyHops)
  const entrypoint = path.join(clientDirectory, 'index.html')
  const jsonLdHashes = existsSync(entrypoint) ? extractInlineJsonLdHashes(readFileSync(entrypoint, 'utf8')) : []
  const scriptSources = ["'self'", 'https://checkout.razorpay.com', ...jsonLdHashes.map((hash) => `'${hash}'`)]
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        connectSrc: ["'self'", 'https://api.razorpay.com', 'https://*.razorpay.com'],
        fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
        formAction: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
        frameAncestors: ["'self'"],
        frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com', 'https://*.razorpay.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        objectSrc: ["'none'"],
        scriptSrc: scriptSources,
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        ...(config.mode === 'live' ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }))
  app.use('/api', (_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('Pragma', 'no-cache')
    next()
  })
  app.use('/api', createApiMutationGuard(config))

  // Razorpay signs the exact byte sequence. This parser must stay ahead of JSON parsing.
  app.post('/api/webhooks/razorpay', express.raw({ type: 'application/json', limit: '256kb' }), createRazorpayWebhookHandler(config, pool))

  app.use(express.json({ limit: '256kb', strict: true, type: 'application/json' }))

  app.get('/api/health', async (_request, response) => {
    if (!pool) {
      response.json({ status: 'ok', mode: config.mode, database: 'unconfigured' })
      return
    }
    try {
      await pool.query('SELECT 1')
      response.json({ status: 'ok', mode: config.mode, database: 'ok' })
    } catch {
      response.status(503).json({ status: 'unavailable', mode: config.mode, database: 'unavailable' })
    }
  })

  app.get('/api/storefront/status', (_request, response) => {
    response.json({ mode: config.mode, setupRequired: !pool })
  })

  app.use('/api/storefront', createStorefrontRouter(config, pool))
  app.use('/api/auth', createAuthRouter(config, pool))
  app.use('/api/account', createAccountRouter(config, pool))
  app.use('/api/checkout', createCheckoutRouter(config, pool))
  app.use('/api/admin', createAdminRouter(config, pool))
  app.use('/api/newsletter', createNewsletterRouter(config, pool))
  app.use('/api/internal/jobs', createInternalJobsRouter(config, pool, runJobs))

  const storageConfig = config.supabaseStorage
  if (storageConfig) {
    app.use('/uploads', async (request, response, next) => {
      if (!pool || !['GET', 'HEAD'].includes(request.method)) {
        next()
        return
      }
      try {
        const storageKey = validateStorageObjectKey(request.path.replace(/^\//, '').split('/').map(decodeURIComponent).join('/'))
        const [mediaRows] = await pool.query<Array<{ public_url: string }>>(
          'SELECT public_url FROM media WHERE storage_key = ? LIMIT 1', [storageKey],
        )
        const mediaUrl = mediaRows[0]?.public_url
        let publicUrl = mediaUrl
        if (!publicUrl) {
          const [derivativeRows] = await pool.query<Array<{ public_url: string }>>(
            'SELECT public_url FROM media_derivatives WHERE storage_key = ? LIMIT 1', [storageKey],
          )
          publicUrl = derivativeRows[0]?.public_url
        }
        if (publicUrl) {
          const candidate = new URL(publicUrl)
          const expectedPath = `/storage/v1/object/public/${encodeURIComponent(storageConfig.bucket)}/`
          if (candidate.origin === storageConfig.url && candidate.pathname.startsWith(expectedPath)) {
            response.redirect(302, candidate.href)
            return
          }
        }
        next()
      } catch {
        response.status(503).json({ error: 'The requested image is temporarily unavailable.' })
      }
    })
  }

  if (config.uploadsDir) {
    app.use('/uploads', express.static(config.uploadsDir, {
      index: false,
      dotfiles: 'deny',
      maxAge: config.mode === 'live' ? '1d' : 0,
      immutable: config.mode === 'live',
    }))
  }

  app.use('/api', (_request, response) => {
    response.status(404).json({ error: 'The requested API endpoint was not found.' })
  })

  if (existsSync(clientDirectory)) {
    app.get('/sitemap.xml', async (_request, response) => {
      try {
        const [rows] = pool ? await pool.query<Array<{ handle: string }>>("SELECT p.handle FROM products p WHERE p.status = 'published' AND EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) ORDER BY p.handle") : [[]]
        const origin = config.publicOrigin.replace(/\/$/, '')
        const paths = ['/', '/policies/shipping', '/policies/returns', '/policies/privacy', '/policies/terms', ...rows.map((row) => `/products/${encodeURIComponent(row.handle)}`)]
        const entries = paths.map((item) => `<url><loc>${(origin + item).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</loc></url>`).join('')
        response.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</urlset>`)
      } catch {
        response.status(503).type('text/plain').send('Sitemap temporarily unavailable.')
      }
    })
    app.use(express.static(clientDirectory, { index: false, maxAge: config.mode === 'live' ? '1h' : 0 }))
    app.get(/^(?!\/api(?:\/|$)).*/, async (request, response, next) => {
      const entrypoint = path.join(clientDirectory, 'index.html')
      if (existsSync(entrypoint)) {
        const publicPage = /^\/products\/[a-z0-9-]+\/?$/i.test(request.path) || /^\/policies\/(shipping|returns|privacy|terms)\/?$/.test(request.path)
        let html = readFileSync(entrypoint, 'utf8')
        if (publicPage) html = html.replace(/<link rel="canonical" href="[^"]*"\s*\/>/, `<link rel="canonical" href="${config.publicOrigin.replace(/\/$/, '')}${request.path.replace(/\/$/, '')}" />`)
        else if (request.path !== '/') html = html.replace('content="index, follow, max-image-preview:large"', 'content="noindex, nofollow"')
        const productPath = request.path.match(/^\/products\/([a-z0-9-]+)\/?$/i)
        if (productPath?.[1] && pool) {
          try {
            const { products } = await listCatalog(pool, { handle: productPath[1] })
            const product = products[0]
            if (product) {
              const url = `${config.publicOrigin.replace(/\/$/, '')}/products/${encodeURIComponent(product.handle)}`
              const schema = JSON.stringify({
                '@context': 'https://schema.org', '@type': 'Product', name: product.title,
                ...(product.description ? { description: product.description } : {}),
                ...(product.images.length ? { image: product.images.map((image) => new URL(image.url, config.publicOrigin).href) } : {}),
                offers: product.variants.map((variant) => ({ '@type': 'Offer', url, priceCurrency: 'INR', price: variant.price.amount, availability: variant.availableForSale ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' })),
              }).replace(/</g, '\\u003c')
              const hash = createHash('sha256').update(schema).digest('base64')
              const policy = response.getHeader('Content-Security-Policy')
              if (typeof policy === 'string') response.setHeader('Content-Security-Policy', policy.replace(/script-src ([^;]+)/, `script-src $1 'sha256-${hash}'`))
              html = html.replace('</head>', `<script type="application/ld+json">${schema}</script></head>`)
            }
          } catch { /* Product pages remain available when metadata cannot be loaded. */ }
        }
        response.type('html').send(html)
      }
      else next()
    })
  }

  const errors: ErrorRequestHandler = (error, _request, response, _next) => {
    if (response.headersSent) return
    const malformedBody = error instanceof SyntaxError && 'body' in error
    const oversizedBody = typeof error === 'object' && error !== null && 'status' in error && error.status === 413
    const status = malformedBody ? 400 : oversizedBody ? 413 : 500
    const message = status === 400
      ? 'The request body is invalid.'
      : status === 413
        ? 'The request body is too large.'
        : 'The request could not be completed.'
    response.status(status).json({ error: message })
  }
  app.use(errors)
  return app
}
