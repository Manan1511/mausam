import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'
import { formatPaise, calculateLineTotal } from '../domain/money.js'
import { validateAddressInput } from '../account/validation.js'
import { RazorpayClient, RazorpayRequestError, type RazorpayOrder } from './razorpay.js'
import { calculateQuoteTotals, fingerprintQuote, type ShippingTaxSettings } from './quote.js'
import { CHECKOUT_RESERVATION_MINUTES } from './reconciliationPolicy.js'

const ACTIVE_ATTEMPT_STATUSES = ['creating', 'pending', 'authorized', 'uncertain', 'reconciliation_required'] as const

interface CartRow extends RowDataPacket {
  id: string
  revision: number | string
  user_id: string | null
  status: string
}

interface QuoteLineRow extends RowDataPacket {
  variant_id: string
  product_id: string
  handle: string
  product_title: string
  category: 'candles' | 'bouquets'
  variant_title: string
  sku: string | null
  image_url: string | null
  quantity: number | string
  price_paise: number | string
  stock_quantity: number | string
  is_active: number
  product_status: string
  reserved_quantity: number | string
}

interface AttemptRow extends RowDataPacket {
  id: string
  order_id: string
  receipt: string
  razorpay_order_id: string | null
  status: string
  amount_paise: number | string
  reservation_expires_at: Date | string
  quote_fingerprint: string
  cart_revision: number | string
}

export interface CheckoutDetails {
  email: string
  phone: string
  address: ReturnType<typeof validateAddressInput>
}

export interface CheckoutSession {
  id: string
  user: { id: string; email: string; emailVerified: boolean; role: 'customer' | 'admin' } | null
}

interface QuoteItem {
  variantId: string
  productId: string
  handle: string
  title: string
  variantTitle: string
  sku: string | null
  imageUrl: string | null
  quantity: number
  unitPricePaise: number
  lineTotalPaise: number
  stockQuantity: number
  reservedQuantity: number
}

export interface CheckoutQuote {
  cartId: string
  cartRevision: number
  fingerprint: string
  currency: 'INR'
  items: Array<{
    variantId: string
    title: string
    variantTitle: string
    quantity: number
    unitPrice: string
    lineTotal: string
    imageUrl: string | null
  }>
  subtotal: string
  shipping: string
  tax: string
  total: string
  address: ReturnType<typeof validateAddressInput>
}

export class CheckoutError extends Error {
  constructor(
    readonly code: 'not_found' | 'invalid' | 'out_of_stock' | 'price_changed' | 'attempt_in_progress' | 'unavailable',
    message: string,
    readonly status: number,
    readonly quote?: CheckoutQuote,
  ) {
    super(message)
    this.name = 'CheckoutError'
  }
}

export function validateCheckoutDetails(value: unknown): CheckoutDetails {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError('Provide your email, phone number, and delivery address.')
  }
  const input = value as Record<string, unknown>
  if (typeof input.email !== 'string' || input.email.length > 320 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    throw new TypeError('Enter a valid email address.')
  }
  const address = validateAddressInput(input.address)
  const phone = typeof input.phone === 'string' ? input.phone : address.phone
  const normalizedPhone = phone.replace(/[\s()-]/g, '')
  if (!/^\+?\d{10,13}$/.test(normalizedPhone)) throw new TypeError('Enter a valid Indian phone number.')
  return { email: input.email.trim().toLowerCase(), phone: normalizedPhone, address }
}

function safeSettings(value: string, key: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value)
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>
  } catch {
    // Rejected below.
  }
  throw new CheckoutError('unavailable', `The ${key} checkout settings are invalid.`, 503)
}

async function readShippingAndTax(connection: PoolConnection): Promise<{
  settings: ShippingTaxSettings
  allowedRegions: string[]
  allowedPostalCodes: string[]
}> {
  const [rows] = await connection.execute<Array<RowDataPacket & { setting_key: string; value_json: string }>>(
    "SELECT setting_key, value_json FROM site_settings WHERE setting_key IN ('shipping', 'tax')",
  )
  const values = new Map(rows.map((row) => [row.setting_key, row.value_json]))
  const shipping = safeSettings(values.get('shipping') ?? '', 'shipping')
  const tax = safeSettings(values.get('tax') ?? '', 'tax')
  const regions = Array.isArray(shipping.serviceRegions) ? shipping.serviceRegions : []
  const postalCodes = Array.isArray(shipping.allowedPostalCodes) ? shipping.allowedPostalCodes : []
  const settings: ShippingTaxSettings = {
    enabled: shipping.enabled !== false,
    flatRatePaise: Number(shipping.flatRatePaise ?? 0),
    freeShippingThresholdPaise: shipping.freeShippingThresholdPaise === null || shipping.freeShippingThresholdPaise === undefined
      ? null
      : Number(shipping.freeShippingThresholdPaise),
    taxInclusive: tax.inclusive !== false,
    taxRateBasisPoints: Number(tax.rateBasisPoints ?? 0),
  }
  if (regions.some((region) => typeof region !== 'string') || postalCodes.some((code) => typeof code !== 'string')) {
    throw new CheckoutError('unavailable', 'The delivery region settings are invalid.', 503)
  }
  return { settings, allowedRegions: regions as string[], allowedPostalCodes: postalCodes as string[] }
}

async function loadQuoteLines(
  connection: PoolConnection,
  cartId: string,
  lock: boolean,
  excludeAttemptId: string | null = null,
): Promise<QuoteLineRow[]> {
  const [rows] = await connection.execute<QuoteLineRow[]>(
    `SELECT v.id AS variant_id, p.id AS product_id, p.handle, p.title AS product_title, p.category,
       v.title AS variant_title, v.sku, p.image_url, cl.quantity, v.price_paise, v.stock_quantity,
       v.is_active, p.status AS product_status,
       COALESCE((SELECT SUM(r.quantity) FROM inventory_reservations r
         WHERE r.variant_id = v.id AND r.status = 'reserved' AND r.expires_at > CURRENT_TIMESTAMP(3)
           AND (CAST(? AS TEXT) IS NULL OR r.checkout_attempt_id <> ?)), 0) AS reserved_quantity
     FROM cart_lines cl JOIN product_variants v ON v.id = cl.variant_id
     JOIN products p ON p.id = v.product_id
     WHERE cl.cart_id = ? ORDER BY v.id ${lock ? 'FOR UPDATE' : ''}`,
    [excludeAttemptId, excludeAttemptId, cartId],
  )
  return rows
}

export async function lockCartImageMedia(connection: PoolConnection, cartId: string): Promise<void> {
  const [references] = await connection.execute<Array<RowDataPacket & { media_id: string | null; image_url: string | null }>>(
    `SELECT DISTINCT p.media_id, p.image_url
     FROM cart_lines cl JOIN product_variants v ON v.id = cl.variant_id
     JOIN products p ON p.id = v.product_id
     WHERE cl.cart_id = ? ORDER BY p.media_id`,
    [cartId],
  )
  const expected = references.flatMap((row) => row.media_id && row.image_url
    ? [{ id: row.media_id, url: row.image_url }]
    : [])
  const mediaIds = [...new Set(expected.map((image) => image.id))]
  if (mediaIds.length === 0) return
  const placeholders = mediaIds.map(() => '?').join(', ')
  const [mediaRows] = await connection.execute<Array<RowDataPacket & { id: string; public_url: string }>>(
    `SELECT id, public_url FROM media WHERE id IN (${placeholders}) ORDER BY id FOR UPDATE`,
    mediaIds,
  )
  const mediaById = new Map(mediaRows.map((media) => [media.id, media.public_url]))
  if (mediaById.size !== mediaIds.length || expected.some((image) => mediaById.get(image.id) !== image.url)) {
    throw new CheckoutError('unavailable', 'A product image changed during checkout. Refresh your bag and try again.', 503)
  }
}

function mapQuoteItems(rows: QuoteLineRow[]): QuoteItem[] {
  if (!rows.length) throw new CheckoutError('invalid', 'Add an item to your bag before checkout.', 400)
  return rows.map((row) => {
    const quantity = Number(row.quantity)
    const price = Number(row.price_paise)
    const stockQuantity = Number(row.stock_quantity)
    const reservedQuantity = Number(row.reserved_quantity)
    if (row.product_status !== 'published' || !row.is_active || stockQuantity - reservedQuantity < quantity) {
      throw new CheckoutError('out_of_stock', `${row.product_title} is no longer available in that quantity.`, 409)
    }
    const lineTotal = calculateLineTotal(price, quantity)
    return {
      variantId: row.variant_id,
      productId: row.product_id,
      handle: row.handle,
      title: row.product_title,
      variantTitle: row.variant_title,
      sku: row.sku,
      imageUrl: row.image_url,
      quantity,
      unitPricePaise: price,
      lineTotalPaise: lineTotal,
      stockQuantity,
      reservedQuantity,
    }
  })
}

async function buildQuote(
  connection: PoolConnection,
  cart: CartRow,
  address: CheckoutDetails['address'],
  lockVariants: boolean,
  excludeAttemptId: string | null = null,
): Promise<{
  quote: CheckoutQuote
  items: QuoteItem[]
  totals: { subtotalPaise: number; shippingPaise: number; taxPaise: number; totalPaise: number }
}> {
  const { settings, allowedRegions, allowedPostalCodes } = await readShippingAndTax(connection)
  if (!allowedRegions.includes('IN')) throw new CheckoutError('unavailable', 'India delivery is currently disabled.', 503)
  if (allowedPostalCodes.length > 0 && !allowedPostalCodes.includes(address.postalCode)) {
    throw new CheckoutError('invalid', 'Delivery is not available to this postal code.', 422)
  }

  const rows = await loadQuoteLines(connection, cart.id, lockVariants, excludeAttemptId)
  const items = mapQuoteItems(rows)
  const subtotalPaise = items.reduce((total, item) => total + item.lineTotalPaise, 0)
  if (!Number.isSafeInteger(subtotalPaise)) throw new CheckoutError('invalid', 'The bag total is too large.', 400)
  const totals = calculateQuoteTotals(subtotalPaise, settings)
  const fingerprint = fingerprintQuote({
    cartRevision: Number(cart.revision),
    postalCode: address.postalCode,
    state: address.state,
    lines: items.map((item) => ({ variantId: item.variantId, quantity: item.quantity, unitPricePaise: item.unitPricePaise })),
    totals,
  })
  return {
    items,
    totals,
    quote: {
      cartId: cart.id,
      cartRevision: Number(cart.revision),
      fingerprint,
      currency: 'INR',
      items: items.map((item) => ({
        variantId: item.variantId,
        title: item.title,
        variantTitle: item.variantTitle,
        quantity: item.quantity,
        unitPrice: formatPaise(item.unitPricePaise),
        lineTotal: formatPaise(item.lineTotalPaise),
        imageUrl: item.imageUrl,
      })),
      subtotal: formatPaise(totals.subtotalPaise),
      shipping: formatPaise(totals.shippingPaise),
      tax: formatPaise(totals.taxPaise),
      total: formatPaise(totals.totalPaise),
      address,
    },
  }
}

async function findActiveAttempt(connection: PoolConnection, cartId: string): Promise<AttemptRow | null> {
  const placeholders = ACTIVE_ATTEMPT_STATUSES.map(() => '?').join(', ')
  const [rows] = await connection.execute<AttemptRow[]>(
    `SELECT a.id, a.order_id, a.receipt, a.razorpay_order_id, a.status, a.amount_paise,
       a.reservation_expires_at, a.quote_fingerprint, a.cart_revision
     FROM checkout_attempts a WHERE a.cart_id = ? AND a.status IN (${placeholders})
     ORDER BY a.created_at DESC LIMIT 1 FOR UPDATE`,
    [cartId, ...ACTIVE_ATTEMPT_STATUSES],
  )
  return rows[0] ?? null
}

async function transaction<T>(pool: Pool, action: (connection: PoolConnection) => Promise<T>): Promise<T> {
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const result = await action(connection)
    await connection.commit()
    return result
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

export async function quoteCheckout(
  pool: Pool,
  session: CheckoutSession,
  rawInput: unknown,
): Promise<CheckoutQuote> {
  const input = validateCheckoutDetails(rawInput)
  const cartId = typeof rawInput === 'object' && rawInput !== null && 'cartId' in rawInput && typeof rawInput.cartId === 'string'
    ? rawInput.cartId
    : ''
  if (!cartId) throw new TypeError('Your bag could not be found.')
  return transaction(pool, async (connection) => {
    const [rows] = await connection.execute<CartRow[]>(
      `SELECT id, revision, user_id, status FROM carts
       WHERE id = ? AND session_id = ? AND status = 'active' AND expires_at > CURRENT_TIMESTAMP(3) FOR UPDATE`,
      [cartId, session.id],
    )
    const cart = rows[0]
    if (!cart) throw new CheckoutError('not_found', 'Your bag could not be found.', 404)
    const activeAttempt = await findActiveAttempt(connection, cart.id)
    if (activeAttempt && Number(activeAttempt.cart_revision) !== Number(cart.revision)) {
      throw new CheckoutError('attempt_in_progress', 'Finish or resolve the existing payment before changing checkout.', 409)
    }
    return (await buildQuote(connection, cart, input.address, false, activeAttempt?.id ?? null)).quote
  })
}

function makeReceipt(): string {
  return `ma${Date.now().toString(36)}${randomBytes(8).toString('hex')}`
}

function makeOrderNumber(): string {
  const date = new Date().toISOString().slice(0, 10).replaceAll('-', '')
  return `MA-${date}-${randomBytes(8).toString('hex').toUpperCase()}`
}

export interface PreparedAttempt {
  attemptId: string
  orderId: string
  receipt: string
  amountPaise: number
  status: string
  razorpayOrderId: string | null
  expiresAt: Date
  createdNow: boolean
}

export async function isExistingOrderSafeToRetry(
  client: Pick<RazorpayClient, 'fetchOrder' | 'fetchOrderPayments'>,
  attempt: PreparedAttempt,
): Promise<boolean> {
  if (attempt.status !== 'pending' || !attempt.razorpayOrderId || attempt.expiresAt.getTime() <= Date.now()) return false
  const [order, payments] = await Promise.all([
    client.fetchOrder(attempt.razorpayOrderId),
    client.fetchOrderPayments(attempt.razorpayOrderId),
  ])
  return order.id === attempt.razorpayOrderId && order.receipt === attempt.receipt &&
    order.amount === attempt.amountPaise && order.currency === 'INR' &&
    order.status === 'created' && order.amountPaid === 0 && payments.length === 0
}

export async function prepareCheckout(
  pool: Pool,
  session: CheckoutSession,
  rawInput: unknown,
): Promise<{ quote: CheckoutQuote; attempt: PreparedAttempt }> {
  const input = validateCheckoutDetails(rawInput)
  if (typeof rawInput !== 'object' || rawInput === null || !('cartId' in rawInput) || typeof rawInput.cartId !== 'string') {
    throw new TypeError('Your bag could not be found.')
  }
  const checkoutInput = rawInput as Record<string, unknown>
  const cartId = checkoutInput.cartId as string
  const expectedFingerprint = typeof checkoutInput.quoteFingerprint === 'string'
    ? checkoutInput.quoteFingerprint
    : ''
  if (!/^[a-f\d]{64}$/i.test(expectedFingerprint)) throw new TypeError('Confirm the latest checkout price before paying.')

  const prepared = await transaction(pool, async (connection) => {
    const [sessionRows] = await connection.execute<Array<RowDataPacket & { id: string }>>(
      'SELECT id FROM sessions WHERE id = ? AND expires_at > CURRENT_TIMESTAMP(3) FOR UPDATE',
      [session.id],
    )
    if (!sessionRows[0]) throw new CheckoutError('not_found', 'Your checkout session has expired. Refresh and try again.', 404)
    const [cartRows] = await connection.execute<CartRow[]>(
      `SELECT id, revision, user_id, status FROM carts
       WHERE id = ? AND session_id = ? AND status = 'active' AND expires_at > CURRENT_TIMESTAMP(3) FOR UPDATE`,
      [cartId, session.id],
    )
    const cart = cartRows[0]
    if (!cart) throw new CheckoutError('not_found', 'Your bag could not be found.', 404)
    const existing = await findActiveAttempt(connection, cart.id)
    if (existing && Number(existing.cart_revision) !== Number(cart.revision)) {
      throw new CheckoutError('attempt_in_progress', 'Finish or resolve the existing payment before changing checkout.', 409)
    }
    if (!existing) {
      const placeholders = ACTIVE_ATTEMPT_STATUSES.map(() => '?').join(', ')
      const [otherAttempts] = await connection.execute<Array<RowDataPacket & { id: string }>>(
        `SELECT a.id FROM checkout_attempts a JOIN carts c ON c.id = a.cart_id
         WHERE c.session_id = ? AND a.cart_id <> ? AND a.status IN (${placeholders})
         ORDER BY a.created_at DESC LIMIT 1 FOR UPDATE`,
        [session.id, cart.id, ...ACTIVE_ATTEMPT_STATUSES],
      )
      if (otherAttempts[0]) {
        throw new CheckoutError('attempt_in_progress', 'Resolve your existing payment before starting another checkout.', 409)
      }
    }
    await lockCartImageMedia(connection, cart.id)
    const { quote, items, totals } = await buildQuote(connection, cart, input.address, true, existing?.id ?? null)
    if (quote.fingerprint !== expectedFingerprint) {
      return { quote, attempt: null as PreparedAttempt | null, priceChanged: true }
    }
    if (existing) {
      if (Number(existing.cart_revision) !== Number(cart.revision) || existing.quote_fingerprint !== quote.fingerprint) {
        throw new CheckoutError('attempt_in_progress', 'Finish or resolve the existing payment before changing checkout.', 409)
      }
      return {
        quote,
        priceChanged: false,
        attempt: {
          attemptId: existing.id,
          orderId: existing.order_id,
          receipt: existing.receipt,
          amountPaise: Number(existing.amount_paise),
          status: existing.status,
          razorpayOrderId: existing.razorpay_order_id,
          expiresAt: existing.reservation_expires_at instanceof Date
            ? existing.reservation_expires_at
            : new Date(existing.reservation_expires_at),
          createdNow: false,
        },
      }
    }

    const attemptId = randomUUID()
    const orderId = randomUUID()
    const receipt = makeReceipt()
    const expiresAt = new Date(Date.now() + CHECKOUT_RESERVATION_MINUTES * 60_000)
    const orderAddress = { ...input.address }
    const orderItemsSnapshot = items.map((item) => ({
      productId: item.productId,
      variantId: item.variantId,
      handle: item.handle,
      title: item.title,
      variantTitle: item.variantTitle,
      sku: item.sku,
      quantity: item.quantity,
      unitPricePaise: item.unitPricePaise,
      lineTotalPaise: item.lineTotalPaise,
      imageUrl: item.imageUrl,
    }))
    const userId = session.user?.role === 'customer' && session.user.emailVerified ? session.user.id : null
    const email = userId ? session.user!.email : input.email
    const { subtotalPaise, shippingPaise, taxPaise, totalPaise } = totals
    await connection.execute(
      `INSERT INTO orders
       (id, order_number, user_id, session_id, cart_id, email, phone, currency, subtotal_paise, shipping_paise,
        tax_paise, total_paise, payment_status, fulfillment_status, address_snapshot, items_snapshot)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?, 'pending', 'unfulfilled', ?, ?)`,
      [orderId, makeOrderNumber(), userId, session.id, cart.id, email, input.phone,
        subtotalPaise, shippingPaise, taxPaise, totalPaise,
        JSON.stringify(orderAddress), JSON.stringify(orderItemsSnapshot)],
    )
    for (const item of items) {
      await connection.execute(
        `INSERT INTO order_items
         (id, order_id, product_id, variant_id, product_title, variant_title, handle, sku, quantity,
          unit_price_paise, line_total_paise, image_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [randomUUID(), orderId, item.productId, item.variantId, item.title, item.variantTitle, item.handle,
          item.sku, item.quantity, item.unitPricePaise, item.lineTotalPaise, item.imageUrl],
      )
    }
    await connection.execute(
      `INSERT INTO checkout_attempts
       (id, order_id, cart_id, cart_revision, quote_fingerprint, receipt, status, amount_paise, reservation_expires_at)
       VALUES (?, ?, ?, ?, ?, ?, 'creating', ?, ?)`,
      [attemptId, orderId, cart.id, Number(cart.revision), quote.fingerprint, receipt,
        totalPaise, expiresAt],
    )
    for (const item of items) {
      await connection.execute(
        `INSERT INTO inventory_reservations (id, checkout_attempt_id, variant_id, quantity, status, expires_at)
         VALUES (?, ?, ?, ?, 'reserved', ?)`,
        [randomUUID(), attemptId, item.variantId, item.quantity, expiresAt],
      )
    }
    await connection.execute(
      `INSERT INTO background_jobs (id, job_key, job_type, payload_json, status, available_at)
       VALUES (?, ?, 'checkout.reconcile', ?, 'queued', CURRENT_TIMESTAMP(3) + (${CHECKOUT_RESERVATION_MINUTES} * INTERVAL '1 minute'))`,
      [randomUUID(), `checkout-reconcile:${attemptId}`, JSON.stringify({ attemptId })],
    )
    return {
      quote,
      priceChanged: false,
      attempt: {
        attemptId,
        orderId,
        receipt,
        amountPaise: totalPaise,
        status: 'creating',
        razorpayOrderId: null,
        expiresAt,
        createdNow: true,
      } satisfies PreparedAttempt,
    }
  })

  if (prepared.priceChanged) {
    throw new CheckoutError('price_changed', 'The checkout total changed. Review the updated total before paying.', 409, prepared.quote)
  }
  if (!prepared.attempt) throw new CheckoutError('unavailable', 'Checkout could not be prepared.', 503)
  return { quote: prepared.quote, attempt: prepared.attempt }
}

async function setProviderOrder(pool: Pool, attemptId: string, order: RazorpayOrder): Promise<void> {
  await pool.execute(
    `UPDATE checkout_attempts SET razorpay_order_id = ?, status = 'pending', last_reconciled_at = CURRENT_TIMESTAMP(3)
     WHERE id = ? AND status IN ('creating', 'uncertain', 'reconciliation_required')`,
    [order.id, attemptId],
  )
}

async function markAttemptUncertain(pool: Pool, attemptId: string, message: string): Promise<void> {
  await transaction(pool, async (connection) => {
    await connection.execute(
      `UPDATE checkout_attempts SET status = 'uncertain' WHERE id = ? AND razorpay_order_id IS NULL`,
      [attemptId],
    )
    await connection.execute(
      `UPDATE background_jobs SET status = 'queued', available_at = CURRENT_TIMESTAMP(3) + INTERVAL '1 minute',
       last_error = ? WHERE job_key = ?`,
      [message.slice(0, 1000), `checkout-reconcile:${attemptId}`],
    )
  })
}

async function failAttempt(pool: Pool, attemptId: string): Promise<void> {
  await transaction(pool, async (connection) => {
    const [rows] = await connection.execute<Array<RowDataPacket & { order_id: string }>>(
      'SELECT order_id FROM checkout_attempts WHERE id = ? FOR UPDATE',
      [attemptId],
    )
    if (!rows[0]) return
    await connection.execute(
      `UPDATE checkout_attempts SET status = 'failed' WHERE id = ? AND status = 'creating'`,
      [attemptId],
    )
    await connection.execute(
      `UPDATE inventory_reservations SET status = 'released' WHERE checkout_attempt_id = ? AND status = 'reserved'`,
      [attemptId],
    )
    await connection.execute(
      `UPDATE orders SET payment_status = 'failed' WHERE id = ? AND payment_status = 'pending'`,
      [rows[0].order_id],
    )
  })
}

export async function ensureRazorpayOrder(
  pool: Pool,
  client: RazorpayClient,
  prepared: PreparedAttempt,
): Promise<{ orderId: string | null; status: string }> {
  if (prepared.razorpayOrderId) {
    if (prepared.expiresAt.getTime() <= Date.now() && ['pending', 'authorized'].includes(prepared.status)) {
      await pool.execute("UPDATE checkout_attempts SET status = 'reconciliation_required' WHERE id = ?", [prepared.attemptId])
      await queuePaymentReconciliation(pool, prepared.attemptId, 'The inventory reservation expired before checkout was resolved.')
      return { orderId: null, status: 'reconciliation_required' }
    }
    return { orderId: prepared.razorpayOrderId, status: prepared.status }
  }
  if (!prepared.createdNow) {
    try {
      const recovered = await client.findOrderByReceipt(prepared.receipt)
      if (recovered && recovered.amount === prepared.amountPaise && recovered.currency === 'INR') {
        await setProviderOrder(pool, prepared.attemptId, recovered)
        return { orderId: recovered.id, status: 'pending' }
      }
    } catch {
      // Keep the attempt and its reservation for the durable reconciler.
    }
    await markAttemptUncertain(pool, prepared.attemptId, 'Razorpay order recovery is pending.')
    return { orderId: null, status: 'uncertain' }
  }

  try {
    const order = await client.createOrder({
      amountPaise: prepared.amountPaise,
      receipt: prepared.receipt,
      notes: { attemptId: prepared.attemptId, orderId: prepared.orderId },
    })
    await setProviderOrder(pool, prepared.attemptId, order)
    return { orderId: order.id, status: 'pending' }
  } catch (error) {
    if (error instanceof RazorpayRequestError && error.uncertain) {
      await markAttemptUncertain(pool, prepared.attemptId, error.message)
      return { orderId: null, status: 'uncertain' }
    }
    await failAttempt(pool, prepared.attemptId)
    throw new CheckoutError('unavailable', 'Payment could not be started. Your stock reservation has been released.', 502)
  }
}

export async function readAttemptForSession(
  pool: Pool,
  session: CheckoutSession,
  attemptId: string,
): Promise<{
  attempt: PreparedAttempt
  orderNumber: string
  paymentStatus: string
  fulfillmentStatus: string
  email: string
}> {
  if (!/^[a-f\d-]{36}$/i.test(attemptId)) throw new CheckoutError('not_found', 'The checkout could not be found.', 404)
  const [rows] = await pool.execute<Array<RowDataPacket & {
    attempt_id: string
    order_id: string
    receipt: string
    razorpay_order_id: string | null
    attempt_status: string
    amount_paise: number | string
    expires_at: Date | string
    order_number: string
    payment_status: string
    fulfillment_status: string
    email: string
    user_id: string | null
    session_id: string | null
  }>>(
    `SELECT a.id AS attempt_id, a.order_id, a.receipt, a.razorpay_order_id, a.status AS attempt_status,
       a.amount_paise, a.reservation_expires_at AS expires_at, o.order_number, o.payment_status,
       o.fulfillment_status, o.email, o.user_id, o.session_id
     FROM checkout_attempts a JOIN orders o ON o.id = a.order_id WHERE a.id = ? LIMIT 1`,
    [attemptId],
  )
  const row = rows[0]
  const isOwner = row && (row.user_id
    ? session.user?.role === 'customer' && session.user.emailVerified && session.user.id === row.user_id
    : session.id === row.session_id)
  if (!row || !isOwner) throw new CheckoutError('not_found', 'The checkout could not be found.', 404)
  return {
    attempt: {
      attemptId: row.attempt_id,
      orderId: row.order_id,
      receipt: row.receipt,
      amountPaise: Number(row.amount_paise),
      status: row.attempt_status,
      razorpayOrderId: row.razorpay_order_id,
      expiresAt: row.expires_at instanceof Date ? row.expires_at : new Date(row.expires_at),
      createdNow: false,
    },
    orderNumber: row.order_number,
    paymentStatus: row.payment_status,
    fulfillmentStatus: row.fulfillment_status,
    email: row.email,
  }
}

export async function queuePaymentReconciliation(pool: Pool, attemptId: string, reason: string): Promise<void> {
  const payload = JSON.stringify({ attemptId, reason: reason.slice(0, 200) })
  await pool.execute(
    `INSERT INTO background_jobs (id, job_key, job_type, payload_json, status, available_at)
     VALUES (?, ?, 'checkout.reconcile', ?, 'queued', CURRENT_TIMESTAMP(3))
     ON CONFLICT (job_key) DO UPDATE SET
       status = CASE WHEN background_jobs.status = 'done' THEN 'queued' ELSE background_jobs.status END,
       available_at = CURRENT_TIMESTAMP(3)`,
    [randomUUID(), `checkout-reconcile:${attemptId}`, payload],
  )
}

export function digestWebhookBody(rawBody: Buffer): string {
  return createHash('sha256').update(rawBody).digest('hex')
}
