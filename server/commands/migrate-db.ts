import 'dotenv/config'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadConfig } from '../config.js'
import { createDatabasePool } from '../db/pool.js'
import { migrations } from '../db/schema.js'
import { runMigrations } from '../db/migrations.js'

async function main(): Promise<void> {
  const config = loadConfig()
  if (!config.database) throw new TypeError('Configure DATABASE_URL before running PostgreSQL migrations.')
  const pool = createDatabasePool(config.database)
  try {
    await runMigrations(pool, migrations)
    const [result] = await pool.query<Array<{ database_name: string; schema_name: string }>>(
      'SELECT current_database() AS database_name, current_schema() AS schema_name',
    )
    process.stdout.write(`Migrations are current for ${result[0]?.database_name}.${result[0]?.schema_name}.\n`)
  } finally {
    await pool.end()
  }
}

function safeErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(error.code)) {
    return error.code
  }
  return error instanceof TypeError ? 'INVALID_CONFIGURATION' : 'MIGRATION_FAILED'
}

const executedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : ''
if (executedPath && import.meta.url === executedPath) {
  main().catch((error: unknown) => {
    process.stderr.write(`PostgreSQL migration failed (${safeErrorCode(error)}). No credentials were printed.\n`)
    process.exitCode = 1
  })
}
