import 'dotenv/config'
import { createAdminUser } from '../auth/service.js'
import { loadConfig } from '../config.js'
import { createDatabasePool } from '../db/pool.js'
import { runMigrations } from '../db/migrations.js'
import { migrations } from '../db/schema.js'

async function main(): Promise<void> {
  const config = loadConfig()
  if (!config.database || !config.sessionSecret) {
    throw new Error('Configure PostgreSQL and SESSION_SECRET before creating an admin.')
  }
  const email = process.env.NEW_ADMIN_EMAIL
  const password = process.env.NEW_ADMIN_PASSWORD
  if (!email || !password) {
    throw new Error('Set NEW_ADMIN_EMAIL and NEW_ADMIN_PASSWORD for this one-time command.')
  }

  const pool = createDatabasePool(config.database)
  try {
    await runMigrations(pool, migrations)
    const userId = await createAdminUser(pool, { email, password })
    process.stdout.write(`Created admin account ${email.trim().toLowerCase()} (${userId}).\n`)
  } finally {
    await pool.end()
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown error.'
  process.stderr.write(`Admin creation failed: ${message}\n`)
  process.exitCode = 1
})
