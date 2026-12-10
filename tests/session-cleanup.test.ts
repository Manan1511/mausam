import assert from 'node:assert/strict'
import test from 'node:test'
import { createJobWorker } from '../server/jobs/worker.ts'
import { loadConfig } from '../server/config.ts'

test('each job batch removes expired sessions and stale throttle buckets in bounded steps', async () => {
  const statements: string[] = []
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async query(sql: string) {
      statements.push(sql)
      return [[], []]
    },
  }
  const pool = {
    async getConnection() { return connection },
    async execute(sql: string) {
      statements.push(sql)
      return [{ affectedRows: 0 }, []]
    },
  } as never
  const worker = createJobWorker(pool, loadConfig({ APP_MODE: 'preview' }))

  await worker.runDue(1)
  await worker.stop()

  assert.ok(statements.some((sql) => /DELETE FROM sessions WHERE id IN \([\s\S]*expires_at <= CURRENT_TIMESTAMP\(3\)[\s\S]*LIMIT 500/i.test(sql)))
  assert.ok(statements.some((sql) => /DELETE FROM auth_rate_limits WHERE key_hash IN \([\s\S]*window_started_at < CURRENT_TIMESTAMP\(3\) - INTERVAL '1 day'[\s\S]*LIMIT 500/i.test(sql)))
})
