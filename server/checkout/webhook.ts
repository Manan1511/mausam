import { randomUUID } from 'node:crypto'
import type { RequestHandler, Response } from 'express'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'
import type { RuntimeConfig } from '../config.js'
import { verifyRazorpayWebhookSignature } from '../domain/security.js'
import { digestWebhookBody } from './service.js'
import { reconcilePayment } from './reconcile.js'
import { RazorpayClient, RazorpayRequestError } from './razorpay.js'
import { syncRefund } from './refunds.js'

interface WebhookRecord extends RowDataPacket {
  payload_hash: string
  status: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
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

async function beginEvent(
  pool: Pool,
  eventId: string,
  payloadHash: string,
  eventType: string,
): Promise<'new' | 'retry' | 'duplicate' | 'conflict'> {
  return transaction(pool, async (connection) => {
    await connection.execute(
      `INSERT INTO webhook_events (event_id, payload_hash, event_type, status)
       VALUES (?, ?, ?, 'received') ON CONFLICT (event_id) DO NOTHING`,
      [eventId, payloadHash, eventType],
    )
    const [rows] = await connection.execute<WebhookRecord[]>(
      'SELECT payload_hash, status FROM webhook_events WHERE event_id = ? FOR UPDATE',
      [eventId],
    )
    const row = rows[0]
    if (!row || row.payload_hash !== payloadHash) {
      await connection.execute(
        "UPDATE webhook_events SET status = 'failed', last_error = 'event id reused with a different payload' WHERE event_id = ?",
        [eventId],
      )
      return 'conflict'
    }
    if (row.status === 'processed' || row.status === 'ignored') return 'duplicate'
    const retry = row.status === 'retry' || row.status === 'failed'
    await connection.execute("UPDATE webhook_events SET status = 'processing', last_error = NULL WHERE event_id = ?", [eventId])
    return retry ? 'retry' : 'new'
  })
}

async function finishEvent(pool: Pool, eventId: string, status: 'processed' | 'ignored' | 'retry', error?: string): Promise<void> {
  await pool.execute(
    `UPDATE webhook_events SET status = ?, last_error = ?,
     processed_at = CASE WHEN ? IN ('processed', 'ignored') THEN CURRENT_TIMESTAMP(3) ELSE NULL END
     WHERE event_id = ?`,
    [status, error?.slice(0, 1000) ?? null, status, eventId],
  )
}

async function queueWebhookRetry(pool: Pool, eventId: string, event: Record<string, unknown>): Promise<void> {
  await pool.execute(
    `INSERT INTO background_jobs (id, job_key, job_type, payload_json, status, available_at)
     VALUES (?, ?, 'webhook.retry', ?, 'queued', CURRENT_TIMESTAMP(3) + INTERVAL '1 minute')
     ON CONFLICT (job_key) DO UPDATE SET
       status = CASE WHEN background_jobs.status = 'done' THEN 'queued' ELSE background_jobs.status END,
       available_at = EXCLUDED.available_at`,
    [randomUUID(), `webhook-retry:${eventId}`, JSON.stringify({ eventId, event })],
  )
}

async function findAttemptId(pool: Pool, client: RazorpayClient, orderId: string): Promise<string | null> {
  const [rows] = await pool.execute<Array<RowDataPacket & { id: string }>>(
    'SELECT id FROM checkout_attempts WHERE razorpay_order_id = ? LIMIT 1',
    [orderId],
  )
  if (rows[0]) return rows[0].id

  const providerOrder = await client.fetchOrder(orderId)
  const attemptId = providerOrder.notes?.attemptId
  if (typeof attemptId !== 'string') return null
  const [attemptRows] = await pool.execute<Array<RowDataPacket & {
    id: string
    receipt: string
    amount_paise: number | string
  }>>(
    'SELECT id, receipt, amount_paise FROM checkout_attempts WHERE id = ? LIMIT 1',
    [attemptId],
  )
  const attempt = attemptRows[0]
  if (!attempt || attempt.receipt !== providerOrder.receipt || Number(attempt.amount_paise) !== providerOrder.amount || providerOrder.currency !== 'INR') {
    return null
  }
  await pool.execute(
    `UPDATE checkout_attempts SET razorpay_order_id = ?, status = 'pending', last_reconciled_at = CURRENT_TIMESTAMP(3)
     WHERE id = ? AND razorpay_order_id IS NULL`,
    [orderId, attempt.id],
  )
  return attempt.id
}

async function processPaymentEvent(
  pool: Pool,
  client: RazorpayClient,
  event: Record<string, unknown>,
  publicOrigin: string,
): Promise<'processed' | 'retry' | 'ignored'> {
  const payload = isRecord(event.payload) ? event.payload : {}
  const paymentPayload = isRecord(payload.payment) ? payload.payment : null
  const paymentEntity = paymentPayload && isRecord(paymentPayload.entity) ? paymentPayload.entity : null
  const orderPayload = isRecord(payload.order) ? payload.order : null
  const orderEntity = orderPayload && isRecord(orderPayload.entity) ? orderPayload.entity : null
  const paymentId = typeof paymentEntity?.id === 'string' ? paymentEntity.id : null
  const orderId = typeof paymentEntity?.order_id === 'string'
    ? paymentEntity.order_id
    : typeof orderEntity?.id === 'string' ? orderEntity.id : null
  if (!paymentId || !orderId) return 'ignored'
  const attemptId = await findAttemptId(pool, client, orderId)
  if (!attemptId) return 'retry'
  const status = await reconcilePayment(pool, client, attemptId, paymentId, publicOrigin)
  return status === 'processing' || status === 'authorized' ? 'retry' : 'processed'
}

async function processRefundEvent(
  pool: Pool,
  client: RazorpayClient,
  event: Record<string, unknown>,
): Promise<'processed' | 'retry' | 'ignored'> {
  const payload = isRecord(event.payload) ? event.payload : {}
  const refundPayload = isRecord(payload.refund) ? payload.refund : null
  const refundEntity = refundPayload && isRecord(refundPayload.entity) ? refundPayload.entity : null
  const refundId = typeof refundEntity?.id === 'string' ? refundEntity.id : null
  if (!refundId) return 'ignored'
  const status = await syncRefund(pool, client, refundId)
  return status === 'processing' ? 'retry' : 'processed'
}

export async function reprocessRazorpayWebhook(
  pool: Pool,
  client: RazorpayClient,
  event: Record<string, unknown>,
  publicOrigin: string,
): Promise<'processed' | 'retry' | 'ignored'> {
  const eventType = typeof event.event === 'string' ? event.event : ''
  return eventType.startsWith('refund.')
    ? processRefundEvent(pool, client, event)
    : eventType.startsWith('payment.') || eventType === 'order.paid'
      ? processPaymentEvent(pool, client, event, publicOrigin)
      : 'ignored'
}

function sendWebhookError(response: Response, status: number, message: string): void {
  response.status(status).json({ error: message })
}

export function createRazorpayWebhookHandler(config: RuntimeConfig, pool: Pool | null): RequestHandler {
  return async (request, response: Response) => {
    if (!pool || !config.razorpay) {
      sendWebhookError(response, 503, 'Payment reconciliation is not configured.')
      return
    }
    if (!Buffer.isBuffer(request.body)) {
      sendWebhookError(response, 400, 'The webhook body is invalid.')
      return
    }
    const signature = request.get('x-razorpay-signature') ?? ''
    if (!verifyRazorpayWebhookSignature(request.body, signature, config.razorpay.webhookSecret)) {
      sendWebhookError(response, 400, 'The webhook signature is invalid.')
      return
    }
    const eventId = request.get('x-razorpay-event-id') ?? ''
    if (!eventId || eventId.length > 128 || !/^[A-Za-z\d._:-]+$/.test(eventId)) {
      sendWebhookError(response, 400, 'The webhook event ID is invalid.')
      return
    }
    let event: unknown
    try {
      event = JSON.parse(request.body.toString('utf8')) as unknown
    } catch {
      sendWebhookError(response, 400, 'The webhook body is invalid.')
      return
    }
    if (!isRecord(event) || typeof event.event !== 'string') {
      sendWebhookError(response, 400, 'The webhook event is invalid.')
      return
    }
    const payloadHash = digestWebhookBody(request.body)
    try {
      const begin = await beginEvent(pool, eventId, payloadHash, event.event)
      if (begin === 'conflict') {
        sendWebhookError(response, 409, 'The webhook event ID was reused with different content.')
        return
      }
      if (begin === 'duplicate') {
        response.status(200).json({ received: true, duplicate: true })
        return
      }

      const client = new RazorpayClient(config.razorpay.keyId, config.razorpay.keySecret)
      const outcome = await reprocessRazorpayWebhook(pool, client, event, config.publicOrigin)
      if (outcome === 'retry') await queueWebhookRetry(pool, eventId, event)
      await finishEvent(pool, eventId, outcome === 'retry' ? 'retry' : outcome)
      response.status(outcome === 'retry' ? 202 : 200).json({ received: true, status: outcome })
    } catch (error) {
      await queueWebhookRetry(pool, eventId, event)
      await finishEvent(pool, eventId, 'retry', error instanceof RazorpayRequestError
        ? 'Razorpay reconciliation is temporarily unavailable.'
        : 'Webhook processing needs retry.')
      if (error instanceof RazorpayRequestError) {
        response.status(202).json({ received: true, status: 'retry' })
        return
      }
      response.status(202).json({ received: true, status: 'retry' })
    }
  }
}
