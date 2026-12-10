import 'dotenv/config'
import { createServer } from 'node:http'
import { createApp } from './app.js'
import { loadConfig } from './config.js'
import { createDatabasePool } from './db/pool.js'
import { runMigrations } from './db/migrations.js'
import { migrations, seedInitialData } from './db/schema.js'
import { bootstrapInitialAdmin } from './auth/service.js'
import { createJobWorker } from './jobs/worker.js'

async function start(): Promise<void> {
  const config = loadConfig()
  const pool = config.database ? createDatabasePool(config.database) : null
  const worker = pool ? createJobWorker(pool, config) : null

  try {
    if (pool) {
      await runMigrations(pool, migrations)
      await seedInitialData(pool)
      await bootstrapInitialAdmin(pool, config.adminBootstrap)
    }
    const server = createServer(createApp({ config, pool, runJobs: worker?.runDue ?? null }))
    worker?.start()
    server.listen(config.port, '0.0.0.0', () => {
      process.stdout.write(`Mausam server listening on port ${config.port} (${config.mode} mode).\n`)
    })

    const shutdown = () => {
      void (worker?.stop() ?? Promise.resolve()).finally(() => {
        server.close(() => {
          void pool?.end().finally(() => { process.exitCode = 0 })
        })
      })
    }
    process.once('SIGINT', shutdown)
    process.once('SIGTERM', shutdown)
  } catch (error) {
    await pool?.end()
    const code = typeof error === 'object' && error !== null && 'code' in error
      ? String(error.code)
      : 'startup_error'
    process.stderr.write(`Mausam server startup failed (${code}). Check the environment, database, and migration state.\n`)
    process.exitCode = 1
  }
}

void start()
