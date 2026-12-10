import { randomUUID } from 'node:crypto'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'
import { formatPaise } from '../domain/money.js'
import { hashGuestOrderToken } from './guestOrderToken.js'
import { validateAddressInput } from './validation.js'

interface AddressRow extends RowDataPacket {
  id: string
  recipient_name: string
  phone: string
  line1: string
  line2: string
  city: string
  state: string
  postal_code: string
  country_code: 'IN'
  is_default: number
  created_at: Date | string
}

interface OrderRow extends RowDataPacket {
  id: string
  order_number: string
  currency: string
  total_paise: number | string
  payment_status: string
  refund_status: string
  fulfillment_status: string
  tracking_number: string | null
  tracking_url: string | null
  created_at: Date | string
}

interface OrderItemRow extends RowDataPacket {
  order_id: string
  product_title: string
  variant_title: string
  quantity: number | string
  unit_price_paise: number | string
  image_url: string | null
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

function mapAddress(row: AddressRow) {
  return {
    id: row.id,
    recipientName: row.recipient_name,
    phone: row.phone,
    line1: row.line1,
    line2: row.line2,
    city: row.city,
    state: row.state,
    postalCode: row.postal_code,
    countryCode: row.country_code,
    isDefault: Boolean(row.is_default),
  }
}

export async function listAddresses(pool: Pool, userId: string) {
  const [rows] = await pool.execute<AddressRow[]>(
    'SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC',
    [userId],
  )
  return rows.map(mapAddress)
}

export async function createAddress(pool: Pool, userId: string, rawAddress: unknown) {
  const input = validateAddressInput(rawAddress)
  const id = randomUUID()
  await transaction(pool, async (connection) => {
    await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId])
    const [rows] = await connection.execute<Array<RowDataPacket & { count: number }>>(
      'SELECT COUNT(*) AS count FROM addresses WHERE user_id = ?',
      [userId],
    )
    const isDefault = input.isDefault || Number(rows[0]?.count ?? 0) === 0
    if (isDefault) await connection.execute('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [userId])
    await connection.execute(
      `INSERT INTO addresses
       (id, user_id, recipient_name, phone, line1, line2, city, state, postal_code, country_code, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, userId, input.recipientName, input.phone, input.line1, input.line2,
        input.city, input.state, input.postalCode, input.countryCode, isDefault ? 1 : 0],
    )
  })
  return { id, ...input, isDefault: input.isDefault || (await listAddresses(pool, userId)).length === 1 }
}

export async function updateAddress(pool: Pool, userId: string, addressId: string, rawAddress: unknown) {
  const input = validateAddressInput(rawAddress)
  return transaction(pool, async (connection) => {
    await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId])
    const [rows] = await connection.execute<AddressRow[]>(
      'SELECT * FROM addresses WHERE id = ? AND user_id = ? FOR UPDATE',
      [addressId, userId],
    )
    if (!rows[0]) return null
    if (input.isDefault) await connection.execute('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [userId])
    await connection.execute(
      `UPDATE addresses SET recipient_name = ?, phone = ?, line1 = ?, line2 = ?, city = ?, state = ?,
       postal_code = ?, country_code = ?, is_default = ? WHERE id = ? AND user_id = ?`,
      [input.recipientName, input.phone, input.line1, input.line2, input.city, input.state,
        input.postalCode, input.countryCode, input.isDefault ? 1 : 0, addressId, userId],
    )
    return { id: addressId, ...input }
  })
}

export async function deleteAddress(pool: Pool, userId: string, addressId: string): Promise<boolean> {
  return transaction(pool, async (connection) => {
    await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId])
    const [rows] = await connection.execute<AddressRow[]>(
      'SELECT * FROM addresses WHERE id = ? AND user_id = ? FOR UPDATE',
      [addressId, userId],
    )
    if (!rows[0]) return false
    await connection.execute('DELETE FROM addresses WHERE id = ? AND user_id = ?', [addressId, userId])
    if (rows[0].is_default) {
      const [nextRows] = await connection.execute<Array<RowDataPacket & { id: string }>>(
        'SELECT id FROM addresses WHERE user_id = ? ORDER BY created_at DESC LIMIT 1 FOR UPDATE',
        [userId],
      )
      if (nextRows[0]) await connection.execute('UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?', [nextRows[0].id, userId])
    }
    return true
  })
}

export async function listCustomerOrders(pool: Pool, userId: string) {
  const [orders] = await pool.execute<OrderRow[]>(
    `SELECT id, order_number, currency, total_paise, payment_status, refund_status, fulfillment_status,
       tracking_number, tracking_url, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`,
    [userId],
  )
  if (!orders.length) return []
  const ids = orders.map((order) => order.id)
  const placeholders = ids.map(() => '?').join(', ')
  const [items] = await pool.execute<OrderItemRow[]>(
    `SELECT order_id, product_title, variant_title, quantity, unit_price_paise, image_url
     FROM order_items WHERE order_id IN (${placeholders}) ORDER BY created_at`,
    ids,
  )
  const itemsByOrder = new Map<string, typeof items>()
  for (const item of items) itemsByOrder.set(item.order_id, [...(itemsByOrder.get(item.order_id) ?? []), item])
  return orders.map((order) => ({
    id: order.id,
    orderNumber: order.order_number,
    currency: order.currency,
    total: formatPaise(Number(order.total_paise)),
    paymentStatus: order.payment_status,
    refundStatus: order.refund_status,
    fulfillmentStatus: order.fulfillment_status,
    trackingNumber: order.tracking_number,
    trackingUrl: order.tracking_url,
    createdAt: order.created_at,
    items: (itemsByOrder.get(order.id) ?? []).map((item) => ({
      title: item.product_title,
      variantTitle: item.variant_title,
      quantity: Number(item.quantity),
      unitPrice: formatPaise(Number(item.unit_price_paise)),
      imageUrl: item.image_url,
    })),
  }))
}

export async function readGuestOrder(pool: Pool, token: string) {
  const tokenHash = hashGuestOrderToken(token)
  if (!tokenHash) return null
  const [orders] = await pool.execute<OrderRow[]>(
    `SELECT o.id, o.order_number, o.currency, o.total_paise, o.payment_status, o.refund_status,
       o.fulfillment_status, o.tracking_number, o.tracking_url, o.created_at
     FROM guest_order_tokens t JOIN orders o ON o.id = t.order_id
     WHERE t.token_hash = ? AND t.revoked_at IS NULL AND t.expires_at > CURRENT_TIMESTAMP(3) LIMIT 1`,
    [tokenHash],
  )
  const order = orders[0]
  if (!order) return null
  const [items] = await pool.execute<OrderItemRow[]>(
    `SELECT order_id, product_title, variant_title, quantity, unit_price_paise, image_url
     FROM order_items WHERE order_id = ? ORDER BY created_at`,
    [order.id],
  )
  return {
    id: order.id,
    orderNumber: order.order_number,
    currency: order.currency,
    total: formatPaise(Number(order.total_paise)),
    paymentStatus: order.payment_status,
    refundStatus: order.refund_status,
    fulfillmentStatus: order.fulfillment_status,
    trackingNumber: order.tracking_number,
    trackingUrl: order.tracking_url,
    createdAt: order.created_at,
    items: items.map((item) => ({
      title: item.product_title,
      variantTitle: item.variant_title,
      quantity: Number(item.quantity),
      unitPrice: formatPaise(Number(item.unit_price_paise)),
      imageUrl: item.image_url,
    })),
  }
}

export async function claimHistoricalGuestOrders(pool: Pool, userId: string, verifiedEmail: string): Promise<number> {
  return transaction(pool, async (connection) => {
    const [rows] = await connection.execute<Array<RowDataPacket & { id: string }>>(
      'SELECT id FROM orders WHERE user_id IS NULL AND email = ? FOR UPDATE',
      [verifiedEmail],
    )
    if (!rows.length) return 0
    await connection.execute('UPDATE orders SET user_id = ? WHERE user_id IS NULL AND email = ?', [userId, verifiedEmail])
    for (const order of rows) {
      await connection.execute(
        `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
         VALUES (?, ?, 'guest_order_claimed', 'order', ?, NULL)`,
        [randomUUID(), userId, order.id],
      )
    }
    return rows.length
  })
}
