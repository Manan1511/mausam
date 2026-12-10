import { randomUUID } from 'node:crypto'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'

export type QueueName = 'jobs' | 'email'

export class QueueRecoveryError extends Error {
  constructor(readonly status: 400 | 404 | 409, message: string) {
    super(message)
    this.name = 'QueueRecoveryError'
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

export async function requeueFailedQueueItem(pool: Pool, queue: QueueName, id: string): Promise<void> {
  if (!/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(id)) {
    throw new QueueRecoveryError(400, 'The queue item ID is invalid.')
  }
  const table = queue === 'jobs' ? 'background_jobs' : 'email_outbox'
  const targetType = queue === 'jobs' ? 'background_job' : 'email_outbox'

  await transaction(pool, async (connection) => {
    const [rows] = await connection.execute<Array<RowDataPacket & {
      status: string; attempts: number | string; last_error: string | null
    }>>(
      `SELECT status, attempts, last_error FROM ${table} WHERE id = ? FOR UPDATE`, [id],
    )
    const item = rows[0]
    if (!item) throw new QueueRecoveryError(404, 'The failed queue item was not found.')
    if (item.status !== 'failed') throw new QueueRecoveryError(409, 'Only failed queue items can be retried.')

    await connection.execute(
      `UPDATE ${table} SET status = 'queued', attempts = 0, available_at = CURRENT_TIMESTAMP(3),
         locked_until = NULL, locked_by = NULL, last_error = NULL, updated_at = CURRENT_TIMESTAMP(3)
       WHERE id = ? AND status = 'failed'`,
      [id],
    )
    await connection.execute(
      `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
       VALUES (?, NULL, 'failed_queue_item_requeued', ?, ?, ?)`,
      [randomUUID(), targetType, id, JSON.stringify({
        queue,
        previousAttempts: Number(item.attempts),
        previousError: item.last_error,
      })],
    )
  })
}
