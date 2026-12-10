import assert from 'node:assert/strict'
import test from 'node:test'
import { consumePersistentRateLimit } from '../server/auth/rateLimitStore.ts'
import type { RateLimitPolicy } from '../server/auth/rateLimit.ts'

interface StoredLimit {
  window_started_at: Date
  attempts: number
  blocked_until: Date | null
}

class MemoryRateLimitPool {
  readonly rows = new Map<string, StoredLimit>()

  async getConnection() {
    return {
      beginTransaction: async () => undefined,
      commit: async () => undefined,
      rollback: async () => undefined,
      release: () => undefined,
      execute: async (sql: string, values: unknown[] = []) => this.execute(sql, values),
    }
  }

  async execute(sql: string, values: unknown[] = []): Promise<[unknown[], unknown]> {
    const [key] = values
    if (sql.startsWith('INSERT INTO auth_rate_limits')) {
      if (!this.rows.has(String(key))) {
        this.rows.set(String(key), { window_started_at: values[1] as Date, attempts: 0, blocked_until: null })
      }
      return [[], {}]
    }
    if (sql.startsWith('SELECT')) {
      const row = this.rows.get(String(key))
      return [row ? [{ ...row }] : [], {}]
    }
    if (sql.startsWith('UPDATE')) {
      const [startedAt, attempts, blockedUntil, updateKey] = values
      const row = this.rows.get(String(updateKey))
      if (row) {
        row.window_started_at = startedAt as Date
        row.attempts = Number(attempts)
        row.blocked_until = blockedUntil as Date | null
      }
      return [[], {}]
    }
    throw new Error(`Unexpected rate-limit query: ${sql}`)
  }
}

const policy: RateLimitPolicy = { maxAttempts: 2, windowMs: 10_000, blockMs: 10_000 }

test('persistent rate limits block repeated checkout requests across calls and expire by policy window', async () => {
  const pool = new MemoryRateLimitPool()
  const secret = 'session-secret-for-rate-limit-tests'

  assert.equal(await consumePersistentRateLimit(pool as never, 'checkout:session-1', secret, policy, 1_000), true)
  assert.equal(await consumePersistentRateLimit(pool as never, 'checkout:session-1', secret, policy, 2_000), true)
  assert.equal(await consumePersistentRateLimit(pool as never, 'checkout:session-1', secret, policy, 3_000), false)
  assert.equal(await consumePersistentRateLimit(pool as never, 'checkout:session-1', secret, policy, 12_000), true)
})

test('persistent rate limits isolate different checkout sessions', async () => {
  const pool = new MemoryRateLimitPool()
  const secret = 'session-secret-for-rate-limit-tests'

  assert.equal(await consumePersistentRateLimit(pool as never, 'checkout:session-1', secret, policy, 1_000), true)
  assert.equal(await consumePersistentRateLimit(pool as never, 'checkout:session-2', secret, policy, 1_000), true)
})
