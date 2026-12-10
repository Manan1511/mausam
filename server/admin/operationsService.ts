import { randomUUID } from 'node:crypto'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'
import { formatPaise } from '../domain/money.js'
import { ADMIN_ORDER_PAGE_SIZE, buildAdminOrderSelectQuery, type AdminOrderListQuery } from './orderQuery.js'
import { validateAdminSetting, validateFulfillmentMutation, validateFulfillmentTransition, validateRefundRestock } from './operationsValidation.js'

const SETTINGS = ['shipping', 'tax', 'contact', 'policies'] as const

interface OrderRow extends RowDataPacket {
  id: string
  order_number: string
  email: string
  phone: string
  currency: string
  subtotal_paise: number | string
  shipping_paise: number | string
  tax_paise: number | string
  total_paise: number | string
  payment_status: string
  refund_status: string
  fulfillment_status: string
  address_snapshot: string
  created_at: Date | string
  tracking_number: string | null
  tracking_url: string | null
  cancellation_reason: string | null
}

interface OrderItemRow extends RowDataPacket {
  order_id: string
  variant_id: string | null
  product_title: string
  variant_title: string
  sku: string | null
  quantity: number | string
  unit_price_paise: number | string
  line_total_paise: number | string
  image_url: string | null
}

function parseSnapshot(value: string): unknown {
  try { return JSON.parse(value) as unknown } catch { return null }
}

export async function readAdminSettings(pool: Pool): Promise<Record<string, unknown>> {
  const [rows] = await pool.execute<Array<RowDataPacket & { setting_key: string; value_json: string }>>(
    'SELECT setting_key, value_json FROM site_settings WHERE setting_key IN (?, ?, ?, ?)', [...SETTINGS],
  )
  const values = new Map(rows.map((row) => [row.setting_key, row.value_json]))
  const settings: Record<string, unknown> = {}
  for (const key of SETTINGS) {
    const raw = values.get(key)
    if (!raw) continue
    try { settings[key] = JSON.parse(raw) as unknown } catch { throw new Error(`Saved ${key} settings are invalid.`) }
  }
  return settings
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

export async function updateAdminSetting(pool: Pool, adminId: string, key: string, rawValue: unknown): Promise<unknown> {
  const value = validateAdminSetting(key, rawValue)
  return transaction(pool, async (connection) => {
    await connection.execute(
      `INSERT INTO site_settings (setting_key, value_json, revision, updated_by) VALUES (?, ?, 1, ?)
       ON CONFLICT (setting_key) DO UPDATE SET value_json = EXCLUDED.value_json,
         revision = site_settings.revision + 1, updated_by = EXCLUDED.updated_by`,
      [key, JSON.stringify(value), adminId],
    )
    await connection.execute(
      `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
       VALUES (?, ?, 'setting_updated', 'setting', ?, ?)` ,
      [randomUUID(), adminId, key, JSON.stringify(value)],
    )
    return value
  })
}

export async function listAdminOrders(
  pool: Pool,
  query: AdminOrderListQuery,
): Promise<{ orders: Array<Record<string, unknown>>; pageInfo: { hasNextPage: boolean; endCursor: string | null } }> {
  const selectQuery = buildAdminOrderSelectQuery(query)
  const [rows] = await pool.execute<OrderRow[]>(
    selectQuery.sql,
    selectQuery.values,
  )
  const hasNextPage = rows.length > ADMIN_ORDER_PAGE_SIZE
  const page = rows.slice(0, ADMIN_ORDER_PAGE_SIZE)
  if (!page.length) return { orders: [], pageInfo: { hasNextPage: false, endCursor: null } }
  const ids = page.map((order) => order.id)
  const placeholders = ids.map(() => '?').join(', ')
  const [itemResult, refundResult] = await Promise.all([pool.execute<OrderItemRow[]>(
    `SELECT order_id, variant_id, product_title, variant_title, sku, quantity, unit_price_paise,
       line_total_paise, image_url FROM order_items WHERE order_id IN (${placeholders}) ORDER BY created_at, id`, ids,
  ), pool.execute<Array<RowDataPacket & { id: string; order_id: string; amount_paise: number | string; status: string; restocked_at: Date | string | null }>>(
    `SELECT r.id, a.order_id, r.amount_paise, r.status, r.restocked_at FROM refund_records r
     JOIN payment_records p ON p.id = r.payment_record_id JOIN checkout_attempts a ON a.id = p.checkout_attempt_id
     WHERE a.order_id IN (${placeholders}) ORDER BY r.created_at`, ids,
  )])
  const [itemRows] = itemResult
  const [refundRows] = refundResult
  const items = new Map<string, OrderItemRow[]>()
  for (const item of itemRows) items.set(item.order_id, [...(items.get(item.order_id) ?? []), item])
  const refunds = new Map<string, Array<{ id: string; amount: string; status: string; restockedAt: string | null }>>()
  for (const refund of refundRows) refunds.set(refund.order_id, [...(refunds.get(refund.order_id) ?? []), {
    id: refund.id,
    amount: formatPaise(Number(refund.amount_paise)),
    status: refund.status,
    restockedAt: refund.restocked_at instanceof Date ? refund.restocked_at.toISOString() : refund.restocked_at,
  }])
  return {
    orders: page.map((order) => ({
      id: order.id,
      orderNumber: order.order_number,
      email: order.email,
      phone: order.phone,
      currency: order.currency,
      subtotal: formatPaise(Number(order.subtotal_paise)),
      shipping: formatPaise(Number(order.shipping_paise)),
      tax: formatPaise(Number(order.tax_paise)),
      total: formatPaise(Number(order.total_paise)),
      paymentStatus: order.payment_status,
      refundStatus: order.refund_status,
      fulfillmentStatus: order.fulfillment_status,
      address: parseSnapshot(order.address_snapshot),
      createdAt: order.created_at instanceof Date ? order.created_at.toISOString() : new Date(order.created_at).toISOString(),
      trackingNumber: order.tracking_number,
      trackingUrl: order.tracking_url,
      cancellationReason: order.cancellation_reason,
      items: (items.get(order.id) ?? []).map((item) => ({
        title: item.product_title,
        variantId: item.variant_id,
        variantTitle: item.variant_title,
        sku: item.sku,
        quantity: Number(item.quantity),
        unitPrice: formatPaise(Number(item.unit_price_paise)),
        lineTotal: formatPaise(Number(item.line_total_paise)),
        imageUrl: item.image_url,
      })),
      refunds: refunds.get(order.id) ?? [],
    })),
    pageInfo: {
      hasNextPage,
      endCursor: hasNextPage ? Buffer.from(String(query.offset + ADMIN_ORDER_PAGE_SIZE)).toString('base64url') : null,
    },
  }
}

export class FulfillmentConflictError extends Error {
  readonly status = 409

  constructor(message: string) {
    super(message)
    this.name = 'FulfillmentConflictError'
  }
}

export async function updateOrderFulfillment(pool: Pool, adminId: string, orderId: string, rawMutation: unknown): Promise<void> {
  const mutation = validateFulfillmentMutation(rawMutation)
  await transaction(pool, async (connection) => {
    const [rows] = await connection.execute<Array<RowDataPacket & {
      id: string; order_number: string; email: string; payment_status: string; refund_status: string; fulfillment_status: string
    }>>(
      'SELECT id, order_number, email, payment_status, refund_status, fulfillment_status FROM orders WHERE id = ? FOR UPDATE', [orderId],
    )
    const order = rows[0]
    if (!order) {
      const error = new Error('The order was not found.')
      error.name = 'OrderNotFoundError'
      throw error
    }
    let nextStatus: ReturnType<typeof validateFulfillmentTransition>
    try {
      nextStatus = validateFulfillmentTransition(order.fulfillment_status, order.payment_status, mutation.action, order.refund_status)
    } catch (error) {
      if (error instanceof TypeError) throw new FulfillmentConflictError(error.message)
      throw error
    }
    if (nextStatus === order.fulfillment_status) return
    if (nextStatus === 'cancelled') {
      const [activeAttempts] = await connection.execute<Array<RowDataPacket & { id: string }>>(
        `SELECT id FROM checkout_attempts WHERE order_id = ?
         AND status IN ('creating', 'pending', 'authorized', 'uncertain', 'reconciliation_required') LIMIT 1 FOR UPDATE`,
        [orderId],
      )
      if (activeAttempts.length) throw new FulfillmentConflictError('Resolve the active payment attempt before cancelling this order.')
      await connection.execute(
        `UPDATE inventory_reservations r SET status = 'released' FROM checkout_attempts a
         WHERE a.id = r.checkout_attempt_id AND a.order_id = ? AND r.status = 'reserved'`,
        [orderId],
      )
    }
    if (nextStatus === 'processing') {
      await connection.execute("UPDATE orders SET fulfillment_status = 'processing' WHERE id = ?", [orderId])
    } else if (nextStatus === 'shipped') {
      await connection.execute(
        `UPDATE orders SET fulfillment_status = 'shipped', tracking_number = ?, tracking_url = ?,
           shipped_at = COALESCE(shipped_at, CURRENT_TIMESTAMP(3)) WHERE id = ?`,
        [mutation.trackingNumber, mutation.trackingUrl, orderId],
      )
      await connection.execute(
        `INSERT INTO email_outbox (id, notification_key, recipient, template_key, payload_json)
         VALUES (?, ?, ?, 'shipment-confirmation', ?) ON CONFLICT (notification_key) DO NOTHING`,
        [randomUUID(), `shipment-confirmation:${orderId}`, order.email,
          JSON.stringify({ orderNumber: order.order_number, trackingNumber: mutation.trackingNumber, trackingUrl: mutation.trackingUrl })],
      )
    } else if (nextStatus === 'delivered') {
      await connection.execute("UPDATE orders SET fulfillment_status = 'delivered', delivered_at = CURRENT_TIMESTAMP(3) WHERE id = ?", [orderId])
    } else {
      await connection.execute(
        `UPDATE orders SET fulfillment_status = 'cancelled', cancelled_at = CURRENT_TIMESTAMP(3), cancellation_reason = ? WHERE id = ?`,
        [mutation.reason, orderId],
      )
    }
    await connection.execute(
      `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
       VALUES (?, ?, 'order_fulfillment_updated', 'order', ?, ?)` ,
      [randomUUID(), adminId, orderId, JSON.stringify({ from: order.fulfillment_status, to: nextStatus, ...mutation })],
    )
  })
}

export class RefundRestockError extends Error {
  constructor(readonly status: 404 | 409, message: string) {
    super(message)
    this.name = 'RefundRestockError'
  }
}

export async function restockRefundItems(pool: Pool, adminId: string, refundId: string, rawItems: unknown): Promise<void> {
  const items = validateRefundRestock(rawItems)
  await transaction(pool, async (connection) => {
    const [refundRows] = await connection.execute<Array<RowDataPacket & {
      id: string; status: string; restocked_at: Date | string | null; order_id: string
    }>>(
      `SELECT r.id, r.status, r.restocked_at, a.order_id FROM refund_records r
       JOIN payment_records p ON p.id = r.payment_record_id
       JOIN checkout_attempts a ON a.id = p.checkout_attempt_id
       WHERE r.id = ? FOR UPDATE`, [refundId],
    )
    const refund = refundRows[0]
    if (!refund) throw new RefundRestockError(404, 'The refund was not found.')
    if (refund.status !== 'processed') throw new RefundRestockError(409, 'Only processed refunds can be restocked.')
    if (refund.restocked_at) throw new RefundRestockError(409, 'This refund has already been restocked.')

    const [orderRows] = await connection.execute<Array<RowDataPacket & { id: string }>>(
      'SELECT id FROM orders WHERE id = ? FOR UPDATE', [refund.order_id],
    )
    if (!orderRows[0]) throw new RefundRestockError(404, 'The refund order was not found.')
    const [orderedRows] = await connection.execute<Array<RowDataPacket & { variant_id: string | null; quantity: number | string }>>(
      `SELECT variant_id, SUM(quantity) AS quantity FROM order_items
       WHERE order_id = ? AND variant_id IS NOT NULL GROUP BY variant_id`, [refund.order_id],
    )
    const ordered = new Map(orderedRows.flatMap((row) => row.variant_id ? [[row.variant_id, Number(row.quantity)] as const] : []))
    const [restockedRows] = await connection.execute<Array<RowDataPacket & { variant_id: string; quantity: number | string }>>(
      `SELECT variant_id, SUM(quantity) AS quantity FROM refund_restock_items
       WHERE order_id = ? GROUP BY variant_id`, [refund.order_id],
    )
    const alreadyRestocked = new Map(restockedRows.map((row) => [row.variant_id, Number(row.quantity)]))

    for (const item of items) {
      const orderedQuantity = ordered.get(item.variantId)
      if (!orderedQuantity) throw new RefundRestockError(409, 'A selected variant was not part of this order.')
      if (item.quantity + (alreadyRestocked.get(item.variantId) ?? 0) > orderedQuantity) {
        throw new RefundRestockError(409, 'Restocked quantity cannot exceed the quantity purchased, including prior refunds.')
      }
      const [variantRows] = await connection.execute<Array<RowDataPacket & { id: string }>>(
        'SELECT id FROM product_variants WHERE id = ? FOR UPDATE', [item.variantId],
      )
      if (!variantRows[0]) throw new RefundRestockError(409, 'The selected product variant no longer exists.')
    }

    for (const item of items) {
      await connection.execute('UPDATE product_variants SET stock_quantity = stock_quantity + ? WHERE id = ?', [item.quantity, item.variantId])
      await connection.execute(
        `INSERT INTO inventory_movements (id, variant_id, order_id, actor_user_id, movement_type, quantity_delta, reference)
         VALUES (?, ?, ?, ?, 'refund_restock', ?, ?)`,
        [randomUUID(), item.variantId, refund.order_id, adminId, item.quantity, `refund:${refundId}`],
      )
      await connection.execute(
        `INSERT INTO refund_restock_items (id, refund_record_id, order_id, variant_id, actor_user_id, quantity)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [randomUUID(), refundId, refund.order_id, item.variantId, adminId, item.quantity],
      )
    }
    await connection.execute('UPDATE refund_records SET restocked_at = CURRENT_TIMESTAMP(3) WHERE id = ?', [refundId])
    await connection.execute(
      `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
       VALUES (?, ?, 'refund_inventory_restocked', 'refund', ?, ?)`,
      [randomUUID(), adminId, refundId, JSON.stringify({ orderId: refund.order_id, items })],
    )
  })
}
