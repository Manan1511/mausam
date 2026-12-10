import { timingSafeEqual } from 'node:crypto'
import express, { type Request } from 'express'
import type { Pool, RowDataPacket } from '../db/pool.js'
import type { RuntimeConfig } from '../config.js'
import type { QueueBatchResult } from './runner.js'
import { QueueRecoveryError, requeueFailedQueueItem } from './recovery.js'

function constantTimeEqual(value: string, expected: string): boolean {
  const left = Buffer.from(value)
  const right = Buffer.from(expected)
  return left.length === right.length && timingSafeEqual(left, right)
}

function isAuthorized(request: Request, secret: string | null): boolean {
  return Boolean(secret && constantTimeEqual(request.get('authorization') ?? '', `Bearer ${secret}`))
}

export function createInternalJobsRouter(
  config: RuntimeConfig,
  pool: Pool | null,
  runJobs: ((maxItems?: number) => Promise<QueueBatchResult>) | null,
): express.Router {
  const router = express.Router()

  router.post('/retry-failed', async (request, response) => {
    if (!isAuthorized(request, config.jobRunnerSecret)) {
      response.status(401).json({ error: 'The job-runner credential is invalid.' })
      return
    }
    if (!pool) {
      response.status(503).json({ error: 'Background jobs are not configured.' })
      return
    }
    const { queue, id } = request.body ?? {}
    if ((queue !== 'jobs' && queue !== 'email') || typeof id !== 'string') {
      response.status(400).json({ error: 'Provide queue "jobs" or "email" and a queue item ID.' })
      return
    }
    try {
      await requeueFailedQueueItem(pool, queue, id)
      response.status(202).json({ status: 'queued' })
    } catch (error) {
      if (error instanceof QueueRecoveryError) {
        response.status(error.status).json({ error: error.message })
        return
      }
      response.status(503).json({ error: 'The failed queue item could not be retried.' })
    }
  })

  router.post('/run', async (request, response) => {
    if (!isAuthorized(request, config.jobRunnerSecret)) {
      response.status(401).json({ error: 'The job-runner credential is invalid.' })
      return
    }
    if (!pool || !runJobs) {
      response.status(503).json({ error: 'Background jobs are not configured.' })
      return
    }
    const maxItems = typeof request.body?.maxItems === 'number' ? request.body.maxItems : 10
    if (!Number.isInteger(maxItems) || maxItems < 1 || maxItems > 50) {
      response.status(400).json({ error: 'maxItems must be an integer from 1 to 50.' })
      return
    }
    try {
      response.status(202).json({ result: await runJobs(maxItems) })
    } catch {
      response.status(503).json({ error: 'The background job batch could not be completed.' })
    }
  })

  router.get('/health', async (request, response) => {
    if (!isAuthorized(request, config.jobRunnerSecret)) {
      response.status(401).json({ error: 'The job-runner credential is invalid.' })
      return
    }
    if (!pool) {
      response.status(503).json({ error: 'Background jobs are not configured.' })
      return
    }
    try {
      const [rows] = await pool.query<Array<RowDataPacket & {
        queue: string
        status: string
        count: number | string
        oldest: Date | string | null
      }>>(
        `SELECT queue, status, COUNT(*) AS count, MIN(available_at) AS oldest FROM (
           SELECT 'jobs' AS queue, status, available_at FROM background_jobs
           UNION ALL
           SELECT 'email' AS queue, status, available_at FROM email_outbox
         ) AS queues GROUP BY queue, status ORDER BY queue, status`,
      )
      response.json({ queues: rows.map((row) => ({
        queue: row.queue,
        status: row.status,
        count: Number(row.count),
        oldestAvailableAt: row.oldest ? new Date(row.oldest).toISOString() : null,
      })) })
    } catch {
      response.status(503).json({ error: 'Background job health could not be loaded.' })
    }
  })

  return router
}
