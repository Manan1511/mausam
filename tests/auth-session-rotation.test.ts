import assert from 'node:assert/strict'
import test from 'node:test'
import { rotateSessionToAnonymous } from '../server/auth/service.ts'

test('session rotation creates one anonymous session and is safe to repeat', async () => {
  let currentSessionExists = true
  let insertedSessions = 0
  let transferredCarts = 0
  let deletedSessions = 0
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql: string, values: unknown[] = []) {
      if (sql.includes('SELECT id FROM sessions WHERE id = ? AND token_hash = ?')) {
        return [currentSessionExists ? [{ id: values[0] }] : [], []]
      }
      if (sql.includes('INSERT INTO sessions')) insertedSessions += 1
      if (sql.includes('UPDATE carts SET session_id = ?')) transferredCarts += 1
      if (sql.includes('DELETE FROM sessions WHERE id = ? AND token_hash = ?')) {
        deletedSessions += 1
        currentSessionExists = false
      }
      return [{ affectedRows: 1 }, []]
    },
  }
  const pool = { async getConnection() { return connection } } as never

  const first = await rotateSessionToAnonymous(pool, 'session-1', 'a'.repeat(43))
  const repeated = await rotateSessionToAnonymous(pool, 'session-1', 'a'.repeat(43))

  assert.ok(first)
  assert.equal(repeated, null)
  assert.equal(insertedSessions, 1)
  assert.equal(transferredCarts, 1)
  assert.equal(deletedSessions, 1)
})
