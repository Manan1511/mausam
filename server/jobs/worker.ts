import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { createTransport } from 'nodemailer'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'
import type { RuntimeConfig } from '../config.js'
import { createSupabaseObjectStorage, type MediaObjectStorage } from '../media/objectStorage.js'
import { pruneExpiredAuthData } from '../auth/service.js'
import { reconcileAttemptByReceipt, reconcilePayment } from '../checkout/reconcile.js'
import { RazorpayClient } from '../checkout/razorpay.js'
import { syncRefund } from '../checkout/refunds.js'
import { reprocessRazorpayWebhook } from '../checkout/webhook.js'
import {
  hasResolvedPaymentOutcome,
  hasUnresolvedPaymentOutcome,
  reconcileEveryProviderPayment,
  shouldEscalateUnresolvedPayment,
} from '../checkout/reconciliationPolicy.js'
import { renderOutboxEmail } from './emailTemplates.js'
import { retryDelayMs } from './retry.js'
import { runQueueBatch, type QueueEntry } from './runner.js'

const MAX_ATTEMPTS = 12
const LEASE_SECONDS = 120
const WORKER_INTERVAL_MS = 30_000

interface QueueRow extends RowDataPacket {
  id: string
  job_type?: string
  payload_json: string
  recipient?: string
  template_key?: string
  attempts: number | string
}

interface CheckoutAttemptRow extends RowDataPacket {
  id: string
  order_id: string
  receipt: string
  razorpay_order_id: string | null
  attempt_status: string
  amount_paise: number | string
  order_number: string
  payment_status: string
}

interface JobPayload extends Record<string, unknown> {
  attemptId?: unknown
  refundId?: unknown
  eventId?: unknown
  event?: unknown
  storageKey?: unknown
}

type QueueKind = QueueEntry['kind']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parsePayload(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value)
    return isRecord(parsed) ? parsed : {}
  } catch {
    return {}
  }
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

async function claimQueue(pool: Pool, kind: QueueKind, workerId: string): Promise<(QueueEntry & QueueRow) | null> {
  const table = kind === 'job' ? 'background_jobs' : 'email_outbox'
  const columns = kind === 'job' ? 'job_type, payload_json' : 'recipient, template_key, payload_json'
  return transaction(pool, async (connection) => {
    const [rows] = await connection.query<QueueRow[]>(
      `SELECT id, ${columns}, attempts FROM ${table}
       WHERE (status = 'queued' AND available_at <= CURRENT_TIMESTAMP(3))
          OR (status = 'processing' AND locked_until <= CURRENT_TIMESTAMP(3))
       ORDER BY available_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`,
    )
    const row = rows[0]
    if (!row) return null
    const attempts = Number(row.attempts) + 1
    await connection.execute(
      `UPDATE ${table} SET status = 'processing', attempts = ?,
         locked_until = CURRENT_TIMESTAMP(3) + (${LEASE_SECONDS} * INTERVAL '1 second'), locked_by = ?, last_error = NULL
       WHERE id = ?`,
      [attempts, workerId, row.id],
    )
    return { ...row, kind, attempts }
  })
}

async function completeQueue(pool: Pool, entry: QueueEntry, workerId: string): Promise<void> {
  const table = entry.kind === 'job' ? 'background_jobs' : 'email_outbox'
  const status = entry.kind === 'job' ? 'done' : 'sent'
  const sentAt = entry.kind === 'email' ? ', sent_at = CURRENT_TIMESTAMP(3)' : ''
  await pool.execute(
    `UPDATE ${table} SET status = '${status}'${sentAt}, locked_until = NULL, locked_by = NULL,
       last_error = NULL, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND locked_by = ? AND status = 'processing'`,
    [entry.id, workerId],
  )
}

async function retryQueue(pool: Pool, entry: QueueEntry, workerId: string, error: unknown): Promise<'retried' | 'failed'> {
  const table = entry.kind === 'job' ? 'background_jobs' : 'email_outbox'
  const status = entry.attempts >= MAX_ATTEMPTS ? 'failed' : 'queued'
  const errorCode = error instanceof Error ? error.name : 'worker_error'
  await pool.execute(
    `UPDATE ${table} SET status = ?, available_at = ?, locked_until = NULL, locked_by = NULL,
       last_error = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND locked_by = ? AND status = 'processing'`,
    [status, new Date(Date.now() + retryDelayMs(entry.attempts)), errorCode.slice(0, 100), entry.id, workerId],
  )
  return status === 'failed' ? 'failed' : 'retried'
}

function razorpayClient(config: RuntimeConfig): RazorpayClient | null {
  return config.razorpay ? new RazorpayClient(config.razorpay.keyId, config.razorpay.keySecret) : null
}

async function flagUnresolvedPayment(pool: Pool, attempt: CheckoutAttemptRow, reason: string): Promise<void> {
  await transaction(pool, async (connection) => {
    const [ageRows] = await connection.execute<Array<RowDataPacket & { age_ms: number | string }>>(
      `SELECT EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP(3) - created_at)) * 1000 AS age_ms
       FROM checkout_attempts WHERE id = ? FOR UPDATE`,
      [attempt.id],
    )
    const overdue = shouldEscalateUnresolvedPayment(Number(ageRows[0]?.age_ms ?? 0))
    await connection.execute(
      `UPDATE checkout_attempts SET status = 'reconciliation_required', last_reconciled_at = CURRENT_TIMESTAMP(3)
       WHERE id = ? AND status NOT IN ('paid', 'failed', 'inventory_exception')`,
      [attempt.id],
    )
    if (overdue) {
      const [updated] = await connection.execute(
        `UPDATE orders SET payment_status = 'payment_exception' WHERE id = ? AND payment_status = 'pending'`,
        [attempt.order_id],
      )
      const changed = 'affectedRows' in updated && Number(updated.affectedRows) > 0
      if (changed) {
        await connection.execute(
          `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
           VALUES (?, NULL, 'payment_reconciliation_overdue', 'order', ?, ?)`,
          [randomUUID(), attempt.order_id, JSON.stringify({ reason })],
        )
      }
    }
  })
}

async function expireConfirmedUnpaidAttempt(pool: Pool, attempt: CheckoutAttemptRow): Promise<void> {
  await transaction(pool, async (connection) => {
    const [rows] = await connection.execute<Array<RowDataPacket & { status: string }>>(
      'SELECT status FROM checkout_attempts WHERE id = ? FOR UPDATE',
      [attempt.id],
    )
    if (!rows[0] || ['paid', 'failed', 'inventory_exception'].includes(rows[0].status)) return
    await connection.execute(
      `UPDATE inventory_reservations SET status = 'released'
       WHERE checkout_attempt_id = ? AND status = 'reserved'`,
      [attempt.id],
    )
    await connection.execute('UPDATE checkout_attempts SET status = \'failed\' WHERE id = ?', [attempt.id])
    await connection.execute(
      `UPDATE orders SET payment_status = 'failed' WHERE id = ? AND payment_status IN ('pending', 'payment_exception')`,
      [attempt.order_id],
    )
    await connection.execute(
      `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
       VALUES (?, NULL, 'unpaid_checkout_expired', 'order', ?, ?)`,
      [randomUUID(), attempt.order_id, JSON.stringify({ source: 'provider_reconciliation' })],
    )
  })
}

export async function reconcileCheckoutAttempt(pool: Pool, client: RazorpayClient, attemptId: string, publicOrigin: string): Promise<'done' | 'retry'> {
  const [rows] = await pool.execute<CheckoutAttemptRow[]>(
    `SELECT a.id, a.order_id, a.receipt, a.razorpay_order_id, a.status AS attempt_status,
       a.amount_paise, o.order_number, o.payment_status
     FROM checkout_attempts a JOIN orders o ON o.id = a.order_id WHERE a.id = ? LIMIT 1`,
    [attemptId],
  )
  const attempt = rows[0]
  if (!attempt) return 'done'

  let orderId = attempt.razorpay_order_id
  if (!orderId) {
    orderId = await reconcileAttemptByReceipt(pool, client, {
      attemptId: attempt.id,
      orderId: attempt.order_id,
      receipt: attempt.receipt,
      amountPaise: Number(attempt.amount_paise),
    })
  }
  if (!orderId) {
    await flagUnresolvedPayment(pool, attempt, 'Razorpay order receipt lookup has not resolved.')
    return 'retry'
  }

  const [providerOrder, payments] = await Promise.all([
    client.fetchOrder(orderId),
    client.fetchOrderPayments(orderId),
  ])
  if (providerOrder.amount !== Number(attempt.amount_paise) || providerOrder.currency !== 'INR') {
    await flagUnresolvedPayment(pool, attempt, 'Razorpay order amount or currency does not match the local order.')
    return 'retry'
  }

  const outcomes = await reconcileEveryProviderPayment(
    payments,
    (paymentId) => reconcilePayment(pool, client, attempt.id, paymentId, publicOrigin),
  )
  if (hasUnresolvedPaymentOutcome(outcomes)) {
    await flagUnresolvedPayment(pool, attempt, 'Razorpay has not confirmed a final payment state.')
    return 'retry'
  }

  if (payments.length > 0 && payments.every((payment) => payment.status === 'failed')) {
    await expireConfirmedUnpaidAttempt(pool, attempt)
    return 'done'
  }
  if (payments.length === 0 && providerOrder.amountPaid === 0 && providerOrder.status === 'created') {
    await expireConfirmedUnpaidAttempt(pool, attempt)
    return 'done'
  }
  if (hasResolvedPaymentOutcome(outcomes)) return 'done'
  await flagUnresolvedPayment(pool, attempt, 'Razorpay has not confirmed a final payment state.')
  return 'retry'
}

async function processBackgroundJob(
  pool: Pool,
  config: RuntimeConfig,
  entry: QueueEntry & QueueRow,
  mediaStorage: MediaObjectStorage | null,
): Promise<void> {
  const payload = parsePayload(entry.payload_json) as JobPayload
  const client = razorpayClient(config)
  switch (entry.job_type) {
    case 'checkout.reconcile':
      if (typeof payload.attemptId !== 'string' || !client) throw new TypeError('Checkout reconciliation is not configured.')
      if (await reconcileCheckoutAttempt(pool, client, payload.attemptId, config.publicOrigin) === 'retry') throw new Error('payment_unresolved')
      return
    case 'refund.sync':
      if (typeof payload.refundId !== 'string' || !client) throw new TypeError('Refund reconciliation is not configured.')
      if (await syncRefund(pool, client, payload.refundId) === 'processing') throw new Error('refund_processing')
      return
    case 'webhook.retry': {
      if (typeof payload.eventId !== 'string' || !isRecord(payload.event) || !client) {
        throw new TypeError('Webhook retry data is invalid.')
      }
      const outcome = await reprocessRazorpayWebhook(pool, client, payload.event, config.publicOrigin)
      await pool.execute(
        `UPDATE webhook_events SET status = ?,
          processed_at = CASE WHEN ? IN ('processed', 'ignored') THEN CURRENT_TIMESTAMP(3) ELSE NULL END,
          last_error = CASE WHEN ? = 'retry' THEN 'Provider state is not final.' ELSE NULL END WHERE event_id = ?`,
        [outcome, outcome, outcome, payload.eventId],
      )
      if (outcome === 'retry') throw new Error('webhook_unresolved')
      return
    }
    case 'media.delete':
      if (typeof payload.storageKey !== 'string' || !mediaStorage) {
        throw new TypeError('Media storage cleanup is not configured.')
      }
      await mediaStorage.remove([payload.storageKey])
      return
    default:
      throw new TypeError('The background job type is not supported.')
  }
}

function validRecipient(value: string | undefined): value is string {
  return Boolean(value && value.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
}

async function processEmailOutbox(
  config: RuntimeConfig,
  transporter: ReturnType<typeof createTransport>,
  entry: QueueEntry & QueueRow,
): Promise<void> {
  if (!validRecipient(entry.recipient)) throw new TypeError('Email recipient is invalid.')
  const rendered = renderOutboxEmail(entry.template_key ?? '', parsePayload(entry.payload_json))
  await transporter.sendMail({
    from: config.smtp?.from,
    to: entry.recipient,
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
  })
}

export function createJobWorker(pool: Pool, config: RuntimeConfig) {
  const workerId = `${hostname().slice(0, 60)}:${randomUUID()}`
  const mediaStorage = config.supabaseStorage ? createSupabaseObjectStorage(config.supabaseStorage) : null
  const transporter = config.smtp ? createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    requireTLS: config.smtp.port === 587,
    auth: { user: config.smtp.user, pass: config.smtp.password },
  }) : null
  let timer: ReturnType<typeof setInterval> | null = null
  let inFlight = false
  let nextKind: QueueKind = 'job'
  let nextAuthCleanupAt = 0

  return {
    async runDue(limit = 10) {
      if (inFlight) return { processed: 0, retried: 0, failed: 0 }
      inFlight = true
      try {
        if (Date.now() >= nextAuthCleanupAt) {
          await pruneExpiredAuthData(pool)
          nextAuthCleanupAt = Date.now() + 60 * 60 * 1000
        }
        return await runQueueBatch({
          limit,
          async claim() {
            const preferred = nextKind
            nextKind = preferred === 'job' ? 'email' : 'job'
            const other = preferred === 'job' ? 'email' : 'job'
            const entry = (preferred === 'email' && !transporter ? null : await claimQueue(pool, preferred, workerId))
              ?? (other === 'email' && !transporter ? null : await claimQueue(pool, other, workerId))
            return entry
          },
          async process(entry) {
            const row = entry as QueueEntry & QueueRow
            if (entry.kind === 'job') await processBackgroundJob(pool, config, row, mediaStorage)
            else if (transporter) await processEmailOutbox(config, transporter, row)
            else throw new Error('SMTP is not configured.')
          },
          complete: (entry) => completeQueue(pool, entry, workerId),
          retry: (entry, error) => retryQueue(pool, entry, workerId, error),
        })
      } finally {
        inFlight = false
      }
    },
    start() {
      if (timer) return
      void this.runDue().catch(() => undefined)
      timer = setInterval(() => { void this.runDue().catch(() => undefined) }, WORKER_INTERVAL_MS)
      timer.unref()
    },
    async stop() {
      if (timer) clearInterval(timer)
      timer = null
      transporter?.close()
    },
  }
}
