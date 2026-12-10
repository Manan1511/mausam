import assert from 'node:assert/strict'
import test from 'node:test'
import { runQueueBatch, type QueueEntry } from '../server/jobs/runner.js'

test('queue batch completes claimed work and stops when both durable queues are empty', async () => {
  const entries: QueueEntry[] = [
    { id: 'job-1', kind: 'job', attempts: 1 },
    { id: 'mail-1', kind: 'email', attempts: 1 },
  ]
  const completed: string[] = []
  const result = await runQueueBatch({
    limit: 10,
    claim: async () => entries.shift() ?? null,
    process: async () => undefined,
    complete: async (entry) => { completed.push(entry.id) },
    retry: async () => 'retried',
  })

  assert.deepEqual(result, { processed: 2, retried: 0, failed: 0 })
  assert.deepEqual(completed, ['job-1', 'mail-1'])
})

test('a failed delivery is rescheduled without preventing later queue work', async () => {
  const entries: QueueEntry[] = [
    { id: 'bad', kind: 'email', attempts: 2 },
    { id: 'good', kind: 'job', attempts: 1 },
  ]
  const retried: string[] = []
  const completed: string[] = []
  const result = await runQueueBatch({
    limit: 2,
    claim: async () => entries.shift() ?? null,
    process: async (entry) => { if (entry.id === 'bad') throw new Error('smtp down') },
    complete: async (entry) => { completed.push(entry.id) },
    retry: async (entry) => { retried.push(entry.id); return 'retried' },
  })

  assert.deepEqual(result, { processed: 1, retried: 1, failed: 0 })
  assert.deepEqual(retried, ['bad'])
  assert.deepEqual(completed, ['good'])
})
