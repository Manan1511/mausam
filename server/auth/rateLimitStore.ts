import { createHmac } from 'node:crypto'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'
import { advanceFailureWindow, isRateLimited, type RateLimitPolicy, type RateLimitState } from './rateLimit.js'

interface RateLimitRow extends RowDataPacket {
  window_started_at: Date | string
  attempts: number | string
  blocked_until: Date | string | null
}

function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value)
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

function hashKey(bucket: string, secret: string): string {
  return createHmac('sha256', secret).update(`rate:${bucket}`).digest('hex')
}

export async function consumePersistentRateLimit(
  pool: Pool,
  bucket: string,
  secret: string,
  policy: RateLimitPolicy,
  nowMs = Date.now(),
): Promise<boolean> {
  const keyHash = hashKey(bucket, secret)
  return transaction(pool, async (connection) => {
    await connection.execute(
      'INSERT INTO auth_rate_limits (key_hash, window_started_at, attempts) VALUES (?, ?, 0) ON CONFLICT (key_hash) DO NOTHING',
      [keyHash, new Date(nowMs)],
    )
    const [rows] = await connection.execute<RateLimitRow[]>(
      'SELECT window_started_at, attempts, blocked_until FROM auth_rate_limits WHERE key_hash = ? FOR UPDATE',
      [keyHash],
    )
    const row = rows[0]
    const current: RateLimitState | null = row ? {
      windowStartedAt: asDate(row.window_started_at).getTime(),
      attempts: Number(row.attempts),
      blockedUntil: row.blocked_until ? asDate(row.blocked_until).getTime() : null,
    } : null
    if (isRateLimited(current, nowMs)) return false

    const next = advanceFailureWindow(current, nowMs, policy)
    await connection.execute(
      'UPDATE auth_rate_limits SET window_started_at = ?, attempts = ?, blocked_until = ? WHERE key_hash = ?',
      [new Date(next.windowStartedAt), next.attempts, next.blockedUntil === null ? null : new Date(next.blockedUntil), keyHash],
    )
    return true
  })
}

export async function clearPersistentRateLimit(pool: Pool, bucket: string, secret: string): Promise<void> {
  await pool.execute('DELETE FROM auth_rate_limits WHERE key_hash = ?', [hashKey(bucket, secret)])
}
