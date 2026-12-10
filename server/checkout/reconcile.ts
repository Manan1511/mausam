import { randomUUID } from 'node:crypto'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'
import { createGuestOrderToken } from '../account/guestOrderToken.js'
import type { CheckoutSession } from './service.js'
import { CheckoutError, queuePaymentReconciliation, readAttemptForSession } from './service.js'
import { RazorpayClient, type RazorpayPayment } from './razorpay.js'

interface AttemptPaymentRow extends RowDataPacket {
  attempt_id: string
  order_id: string
  cart_id: string
  receipt: string
  razorpay_order_id: string | null
  attempt_status: string
  attempt_amount_paise: number | string
  order_number: string
  order_total_paise: number | string
  order_payment_status: string
  order_fulfillment_status: string
  user_id: string | null
  session_id: string | null
}

interface ReservationRow extends RowDataPacket {
  variant_id: string
  quantity: number | string
  status: string
  expires_at: Date | string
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

async function upsertPayment(
  connection: PoolConnection,
  attemptId: string,
  payment: RazorpayPayment,
  normalizedStatus: 'authorized' | 'captured' | 'failed' | 'created',
): Promise<boolean> {
  const [existingRows] = await connection.execute<Array<RowDataPacket & { status: string }>>(
    'SELECT status FROM payment_records WHERE razorpay_payment_id = ? FOR UPDATE',
    [payment.id],
  )
  const alreadyCaptured = existingRows[0]?.status === 'captured'
  await connection.execute(
    `INSERT INTO payment_records
     (id, checkout_attempt_id, razorpay_payment_id, status, amount_paise, currency, captured_at, raw_status)
     VALUES (?, ?, ?, ?, ?, ?, CASE WHEN ? = 'captured' THEN CURRENT_TIMESTAMP(3) ELSE NULL END, ?)
     ON CONFLICT (razorpay_payment_id) DO UPDATE SET
       status = CASE WHEN payment_records.status = 'captured' THEN 'captured' ELSE EXCLUDED.status END,
       amount_paise = EXCLUDED.amount_paise, currency = EXCLUDED.currency,
       captured_at = CASE WHEN payment_records.status = 'captured' OR EXCLUDED.status = 'captured'
         THEN COALESCE(payment_records.captured_at, CURRENT_TIMESTAMP(3)) ELSE payment_records.captured_at END,
       raw_status = EXCLUDED.raw_status`,
    [randomUUID(), attemptId, payment.id, normalizedStatus, payment.amount, payment.currency,
      normalizedStatus, payment.status],
  )
  return alreadyCaptured
}

async function setPaymentException(
  connection: PoolConnection,
  attempt: AttemptPaymentRow,
  payment: RazorpayPayment,
  message: string,
): Promise<void> {
  await connection.execute(
    `UPDATE checkout_attempts SET status = 'reconciliation_required' WHERE id = ?`,
    [attempt.attempt_id],
  )
  await connection.execute(
    `UPDATE orders SET payment_status = 'payment_exception' WHERE id = ?`,
    [attempt.order_id],
  )
  await connection.execute(
    `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
     VALUES (?, NULL, 'payment_exception', 'order', ?, ?)`,
    [randomUUID(), attempt.order_id, JSON.stringify({ paymentId: payment.id, issue: message })],
  )
}

async function queueOrderConfirmation(
  connection: PoolConnection,
  attempt: AttemptPaymentRow,
  publicOrigin: string,
): Promise<void> {
  const orderAccessUrl = attempt.user_id ? null : (() => {
    const access = createGuestOrderToken()
    return { ...access, url: `${publicOrigin}/order/lookup?token=${encodeURIComponent(access.token)}` }
  })()
  if (orderAccessUrl) {
    await connection.execute(
      `INSERT INTO guest_order_tokens (id, order_id, token_hash, expires_at)
       VALUES (?, ?, ?, CURRENT_TIMESTAMP(3) + INTERVAL '90 days')`,
      [randomUUID(), attempt.order_id, orderAccessUrl.hash],
    )
  }
  await connection.execute(
    `INSERT INTO email_outbox (id, notification_key, recipient, template_key, payload_json)
     VALUES (?, ?, (SELECT email FROM orders WHERE id = ?), 'order-confirmation', ?)
     ON CONFLICT (notification_key) DO NOTHING`,
    [randomUUID(), `order-confirmation:${attempt.order_id}`, attempt.order_id,
      JSON.stringify({ orderId: attempt.order_id, orderNumber: attempt.order_number, ...(orderAccessUrl ? { orderUrl: orderAccessUrl.url } : {}) })],
  )
}

async function applyCapturedPayment(
  connection: PoolConnection,
  attempt: AttemptPaymentRow,
  payment: RazorpayPayment,
  publicOrigin: string,
): Promise<'captured' | 'overpaid' | 'inventory_exception' | 'already_processed' | 'payment_exception'> {
  const alreadyCaptured = await upsertPayment(connection, attempt.attempt_id, payment, 'captured')
  if (alreadyCaptured) return 'already_processed'

  const [sumRows] = await connection.execute<Array<RowDataPacket & { captured_paise: number | string }>>(
    `SELECT COALESCE(SUM(amount_paise), 0) AS captured_paise FROM payment_records
     WHERE checkout_attempt_id = ? AND status = 'captured'`,
    [attempt.attempt_id],
  )
  const capturedPaise = Number(sumRows[0]?.captured_paise ?? 0)
  const orderTotal = Number(attempt.order_total_paise)
  if (capturedPaise > orderTotal || attempt.order_payment_status === 'paid' ||
    attempt.order_payment_status === 'paid_inventory_exception' ||
    attempt.order_payment_status === 'overpaid' || attempt.order_payment_status === 'partially_refunded' ||
    attempt.order_payment_status === 'refunded') {
    await connection.execute(
      `UPDATE orders SET payment_status = CASE WHEN ? > total_paise THEN 'overpaid' ELSE payment_status END,
       inventory_exception = CASE WHEN ? > total_paise THEN 1 ELSE inventory_exception END
       WHERE id = ?`,
      [capturedPaise, capturedPaise, attempt.order_id],
    )
    await connection.execute(
      `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
       VALUES (?, NULL, 'additional_payment_captured', 'order', ?, ?)`,
      [randomUUID(), attempt.order_id, JSON.stringify({ paymentId: payment.id, capturedPaise })],
    )
    return 'overpaid'
  }
  if (payment.amount !== orderTotal || payment.currency !== 'INR') {
    await setPaymentException(connection, attempt, payment, 'Captured payment amount or currency did not match the order.')
    return 'payment_exception'
  }

  const [reservationRows] = await connection.execute<ReservationRow[]>(
    `SELECT variant_id, quantity, status, expires_at FROM inventory_reservations
     WHERE checkout_attempt_id = ? ORDER BY variant_id FOR UPDATE`,
    [attempt.attempt_id],
  )
  if (!reservationRows.length) {
    await connection.execute(
      `UPDATE orders SET payment_status = 'paid_inventory_exception', fulfillment_status = 'exception', inventory_exception = 1
       WHERE id = ?`,
      [attempt.order_id],
    )
    await connection.execute("UPDATE checkout_attempts SET status = 'inventory_exception' WHERE id = ?", [attempt.attempt_id])
    await queueOrderConfirmation(connection, attempt, publicOrigin)
    await connection.execute(
      `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
       VALUES (?, NULL, 'payment_without_inventory_reservation', 'order', ?, ?)`,
      [randomUUID(), attempt.order_id, JSON.stringify({ paymentId: payment.id, amountPaise: payment.amount })],
    )
    return 'inventory_exception'
  }

  let inventoryAvailable = true
  for (const reservation of reservationRows) {
    const [variantRows] = await connection.execute<Array<RowDataPacket & { stock_quantity: number | string }>>(
      'SELECT stock_quantity FROM product_variants WHERE id = ? FOR UPDATE',
      [reservation.variant_id],
    )
    const stock = Number(variantRows[0]?.stock_quantity ?? -1)
    const [otherRows] = await connection.execute<Array<RowDataPacket & { quantity: number | string }>>(
      `SELECT COALESCE(SUM(quantity), 0) AS quantity FROM inventory_reservations
       WHERE variant_id = ? AND checkout_attempt_id <> ? AND status = 'reserved' AND expires_at > CURRENT_TIMESTAMP(3)`,
      [reservation.variant_id, attempt.attempt_id],
    )
    const otherReserved = Number(otherRows[0]?.quantity ?? 0)
    if (stock - otherReserved < Number(reservation.quantity)) inventoryAvailable = false
  }

  if (inventoryAvailable) {
    for (const reservation of reservationRows) {
      const quantity = Number(reservation.quantity)
      await connection.execute('UPDATE product_variants SET stock_quantity = stock_quantity - ? WHERE id = ?', [quantity, reservation.variant_id])
      await connection.execute(
        `INSERT INTO inventory_movements (id, variant_id, order_id, movement_type, quantity_delta, reference)
         VALUES (?, ?, ?, 'sale', ?, ?)`,
        [randomUUID(), reservation.variant_id, attempt.order_id, -quantity, attempt.order_id],
      )
    }
    await connection.execute(
      `UPDATE inventory_reservations SET status = 'consumed' WHERE checkout_attempt_id = ? AND status = 'reserved'`,
      [attempt.attempt_id],
    )
    await connection.execute(
      `UPDATE orders SET payment_status = 'paid', fulfillment_status = 'unfulfilled' WHERE id = ?`,
      [attempt.order_id],
    )
    await connection.execute("UPDATE checkout_attempts SET status = 'paid' WHERE id = ?", [attempt.attempt_id])
    await connection.execute("UPDATE carts SET status = 'converted' WHERE id = ?", [attempt.cart_id])
    await queueOrderConfirmation(connection, attempt, publicOrigin)
    await connection.execute(
      `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
       VALUES (?, NULL, 'payment_captured', 'order', ?, ?)`,
      [randomUUID(), attempt.order_id, JSON.stringify({ paymentId: payment.id, amountPaise: payment.amount })],
    )
    return 'captured'
  }

  await connection.execute("UPDATE inventory_reservations SET status = 'released' WHERE checkout_attempt_id = ? AND status = 'reserved'", [attempt.attempt_id])
  await connection.execute(
    `UPDATE orders SET payment_status = 'paid_inventory_exception', fulfillment_status = 'exception', inventory_exception = 1 WHERE id = ?`,
    [attempt.order_id],
  )
  await connection.execute("UPDATE checkout_attempts SET status = 'inventory_exception' WHERE id = ?", [attempt.attempt_id])
  await queueOrderConfirmation(connection, attempt, publicOrigin)
  await connection.execute(
    `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
     VALUES (?, NULL, 'late_payment_inventory_exception', 'order', ?, ?)`,
    [randomUUID(), attempt.order_id, JSON.stringify({ paymentId: payment.id, amountPaise: payment.amount })],
  )
  return 'inventory_exception'
}

export async function applyVerifiedPayment(
  pool: Pool,
  attemptId: string,
  payment: RazorpayPayment,
  publicOrigin: string,
): Promise<'captured' | 'authorized' | 'failed' | 'processing' | 'overpaid' | 'inventory_exception' | 'payment_exception' | 'already_processed'> {
  const result = await transaction(pool, async (connection) => {
    const [attemptRows] = await connection.execute<AttemptPaymentRow[]>(
      `SELECT a.id AS attempt_id, a.order_id, a.cart_id, a.receipt, a.razorpay_order_id,
       a.status AS attempt_status, a.amount_paise AS attempt_amount_paise,
       o.order_number, o.total_paise AS order_total_paise, o.payment_status AS order_payment_status,
       o.fulfillment_status AS order_fulfillment_status, o.user_id, o.session_id
       FROM checkout_attempts a JOIN orders o ON o.id = a.order_id WHERE a.id = ? FOR UPDATE`,
      [attemptId],
    )
    const attempt = attemptRows[0]
    if (!attempt) throw new CheckoutError('not_found', 'The checkout could not be found.', 404)
    if (!attempt.razorpay_order_id || payment.order_id !== attempt.razorpay_order_id) {
      throw new CheckoutError('invalid', 'The payment does not belong to this checkout.', 400)
    }

    const normalizedStatus = payment.captured || payment.status === 'captured' || payment.status === 'refunded'
      ? 'captured'
      : payment.status === 'authorized'
        ? 'authorized'
        : payment.status === 'failed'
          ? 'failed'
          : 'created'
    if (payment.amount !== Number(attempt.attempt_amount_paise) || payment.currency !== 'INR') {
      await upsertPayment(connection, attempt.attempt_id, payment, normalizedStatus)
      await setPaymentException(connection, attempt, payment, 'Payment amount or currency did not match the checkout.')
      return 'payment_exception' as const
    }
    if (normalizedStatus === 'authorized') {
      const alreadyCaptured = await upsertPayment(connection, attempt.attempt_id, payment, 'authorized')
      if (alreadyCaptured) return 'already_processed' as const
      await connection.execute("UPDATE checkout_attempts SET status = 'authorized' WHERE id = ? AND status NOT IN ('paid', 'inventory_exception')", [attemptId])
      return 'authorized' as const
    }
    if (normalizedStatus === 'failed') {
      const alreadyCaptured = await upsertPayment(connection, attempt.attempt_id, payment, 'failed')
      if (alreadyCaptured) return 'already_processed' as const
      return 'failed' as const
    }
    if (normalizedStatus === 'created') {
      await upsertPayment(connection, attempt.attempt_id, payment, 'created')
      return 'processing' as const
    }

    if (payment.amount !== Number(attempt.attempt_amount_paise) || payment.currency !== 'INR') {
      await upsertPayment(connection, attempt.attempt_id, payment, 'captured')
      await setPaymentException(connection, attempt, payment, 'Captured payment did not match the reserved checkout amount or currency.')
      return 'payment_exception' as const
    }
    return applyCapturedPayment(connection, attempt, payment, publicOrigin)
  })

  if (result === 'authorized' || result === 'processing' || result === 'failed' ||
    result === 'payment_exception' || result === 'inventory_exception') {
    await queuePaymentReconciliation(pool, attemptId, result)
  }
  return result
}

export async function reconcilePayment(
  pool: Pool,
  client: RazorpayClient,
  attemptId: string,
  paymentId: string,
  publicOrigin: string,
): Promise<Awaited<ReturnType<typeof applyVerifiedPayment>>> {
  try {
    const payment = await client.fetchPayment(paymentId)
    return await applyVerifiedPayment(pool, attemptId, payment, publicOrigin)
  } catch (error) {
    if (error instanceof CheckoutError) throw error
    await queuePaymentReconciliation(pool, attemptId, 'Payment provider status could not be confirmed.')
    return 'processing'
  }
}

export async function reconcileAttemptByReceipt(
  pool: Pool,
  client: RazorpayClient,
  attempt: { attemptId: string; orderId: string; receipt: string; amountPaise: number },
): Promise<string | null> {
  try {
    const order = await client.findOrderByReceipt(attempt.receipt)
    if (!order || order.amount !== attempt.amountPaise || order.currency !== 'INR') return null
    await pool.execute(
      `UPDATE checkout_attempts SET razorpay_order_id = ?, status = 'pending', last_reconciled_at = CURRENT_TIMESTAMP(3)
       WHERE id = ? AND razorpay_order_id IS NULL`,
      [order.id, attempt.attemptId],
    )
    return order.id
  } catch {
    return null
  }
}

export async function reconcileOwnedAttempt(
  pool: Pool,
  client: RazorpayClient,
  session: CheckoutSession,
  attemptId: string,
  publicOrigin: string,
): Promise<Awaited<ReturnType<typeof readAttemptForSession>>> {
  const current = await readAttemptForSession(pool, session, attemptId)
  if (!current.attempt.razorpayOrderId && ['creating', 'uncertain', 'reconciliation_required'].includes(current.attempt.status)) {
    const recovered = await reconcileAttemptByReceipt(pool, client, current.attempt)
    if (recovered) {
      const [payments] = await pool.execute<Array<RowDataPacket & { id: string }>>(
        `SELECT p.razorpay_payment_id AS id FROM payment_records p
         WHERE p.checkout_attempt_id = ? AND p.status IN ('authorized', 'captured') ORDER BY p.created_at DESC LIMIT 1`,
        [attemptId],
      )
      const paymentId = payments[0]?.id
      if (paymentId) await reconcilePayment(pool, client, attemptId, paymentId, publicOrigin)
    }
  }
  return readAttemptForSession(pool, session, attemptId)
}
