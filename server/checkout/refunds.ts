import { randomUUID } from 'node:crypto'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'
import type { RazorpayClient, RazorpayRefund } from './razorpay.js'

interface RefundContext extends RowDataPacket {
  payment_record_id: string
  order_id: string
  payment_amount_paise: number | string
  currency: string
}

export type RefundStatus = 'none' | 'processing' | 'failed' | 'partially_refunded' | 'refunded' | 'exception'

export function calculateRefundStatus(
  capturedPaise: number,
  refundedPaise: number,
  pendingRefundCount: number,
  failedRefundCount: number,
): RefundStatus {
  if (![capturedPaise, refundedPaise, pendingRefundCount, failedRefundCount].every(Number.isSafeInteger) ||
    capturedPaise < 0 || refundedPaise < 0 || pendingRefundCount < 0 || failedRefundCount < 0 ||
    refundedPaise > capturedPaise) return 'exception'
  if (refundedPaise > 0 && refundedPaise === capturedPaise) return 'refunded'
  if (refundedPaise > 0) return 'partially_refunded'
  if (pendingRefundCount > 0) return 'processing'
  if (failedRefundCount > 0) return 'failed'
  return 'none'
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

export async function applyVerifiedRefund(pool: Pool, refund: RazorpayRefund): Promise<'synced' | 'processing' | 'exception'> {
  const result = await transaction(pool, async (connection) => {
    const [contextRows] = await connection.execute<RefundContext[]>(
      `SELECT pr.id AS payment_record_id, o.id AS order_id, pr.amount_paise AS payment_amount_paise, pr.currency
       FROM payment_records pr JOIN checkout_attempts a ON a.id = pr.checkout_attempt_id
       JOIN orders o ON o.id = a.order_id WHERE pr.razorpay_payment_id = ? FOR UPDATE`,
      [refund.payment_id],
    )
    const context = contextRows[0]
    if (!context) return 'processing' as const
    if (refund.currency !== context.currency || refund.amount < 1) {
      await connection.execute(
        `UPDATE orders SET refund_status = 'exception' WHERE id = ?`,
        [context.order_id],
      )
      await connection.execute(
        `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
         VALUES (?, NULL, 'refund_exception', 'order', ?, ?)`,
        [randomUUID(), context.order_id, JSON.stringify({ refundId: refund.id, issue: 'invalid amount or currency' })],
      )
      return 'exception' as const
    }

    await connection.execute(
      `INSERT INTO refund_records (id, payment_record_id, razorpay_refund_id, amount_paise, status, raw_status)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (razorpay_refund_id) DO UPDATE SET
         status = CASE WHEN refund_records.status = 'processed' THEN 'processed' ELSE EXCLUDED.status END,
         amount_paise = EXCLUDED.amount_paise, raw_status = EXCLUDED.raw_status`,
      [randomUUID(), context.payment_record_id, refund.id, refund.amount, refund.status, refund.status],
    )
    const [paymentRefundRows] = await connection.execute<Array<RowDataPacket & { refunded_paise: number | string }>>(
      `SELECT COALESCE(SUM(amount_paise), 0) AS refunded_paise FROM refund_records
       WHERE payment_record_id = ? AND status <> 'failed'`, [context.payment_record_id],
    )
    const paymentRefunded = Number(paymentRefundRows[0]?.refunded_paise ?? 0)
    const paymentAmount = Number(context.payment_amount_paise)
    if (paymentRefunded > paymentAmount) {
      await connection.execute("UPDATE orders SET refund_status = 'exception' WHERE id = ?", [context.order_id])
      await connection.execute(
        `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
         VALUES (?, NULL, 'refund_exception', 'order', ?, ?)`,
        [randomUUID(), context.order_id, JSON.stringify({ refundId: refund.id, paymentRefunded, paymentAmount })],
      )
      return 'exception' as const
    }

    const [totalsRows] = await connection.execute<Array<RowDataPacket & {
      captured_paise: number | string
      refunded_paise: number | string
      pending_count: number | string
      failed_count: number | string
    }>>(
      `SELECT
         (SELECT COALESCE(SUM(pr.amount_paise), 0) FROM payment_records pr
          JOIN checkout_attempts a ON a.id = pr.checkout_attempt_id WHERE a.order_id = ? AND pr.status = 'captured') AS captured_paise,
         (SELECT COALESCE(SUM(r.amount_paise), 0) FROM refund_records r
          JOIN payment_records pr ON pr.id = r.payment_record_id JOIN checkout_attempts a ON a.id = pr.checkout_attempt_id
          WHERE a.order_id = ? AND r.status = 'processed') AS refunded_paise,
         (SELECT COUNT(*) FROM refund_records r JOIN payment_records pr ON pr.id = r.payment_record_id
          JOIN checkout_attempts a ON a.id = pr.checkout_attempt_id WHERE a.order_id = ? AND r.status IN ('created', 'pending')) AS pending_count,
         (SELECT COUNT(*) FROM refund_records r JOIN payment_records pr ON pr.id = r.payment_record_id
          JOIN checkout_attempts a ON a.id = pr.checkout_attempt_id WHERE a.order_id = ? AND r.status = 'failed') AS failed_count`,
      [context.order_id, context.order_id, context.order_id, context.order_id],
    )
    const totals = totalsRows[0]
    const refundStatus = calculateRefundStatus(
      Number(totals?.captured_paise ?? 0), Number(totals?.refunded_paise ?? 0),
      Number(totals?.pending_count ?? 0), Number(totals?.failed_count ?? 0),
    )
    await connection.execute('UPDATE orders SET refund_status = ? WHERE id = ?', [refundStatus, context.order_id])
    if (refundStatus === 'exception') {
      await connection.execute(
        `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
         VALUES (?, NULL, 'refund_exception', 'order', ?, ?)`,
        [randomUUID(), context.order_id, JSON.stringify({ refundId: refund.id, capturedPaise: Number(totals?.captured_paise ?? 0), refundedPaise: Number(totals?.refunded_paise ?? 0) })],
      )
      return 'exception' as const
    }
    await connection.execute(
      `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
       VALUES (?, NULL, 'refund_status_synced', 'order', ?, ?)`,
      [randomUUID(), context.order_id, JSON.stringify({ refundId: refund.id, status: refund.status, amountPaise: refund.amount })],
    )
    return refund.status === 'created' || refund.status === 'pending' ? 'processing' as const : 'synced' as const
  })
  if (result === 'processing') {
    await pool.execute(
      `INSERT INTO background_jobs (id, job_key, job_type, payload_json, status, available_at)
       VALUES (?, ?, 'refund.sync', ?, 'queued', CURRENT_TIMESTAMP(3) + INTERVAL '1 minute')
       ON CONFLICT (job_key) DO UPDATE SET
         status = CASE WHEN background_jobs.status = 'done' THEN 'queued' ELSE background_jobs.status END,
         available_at = EXCLUDED.available_at`,
      [randomUUID(), `refund-sync:${refund.id}`, JSON.stringify({ refundId: refund.id })],
    )
  }
  return result
}

export async function syncRefund(pool: Pool, client: RazorpayClient, refundId: string) {
  const refund = await client.fetchRefund(refundId)
  return applyVerifiedRefund(pool, refund)
}
