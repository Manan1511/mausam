import 'dotenv/config'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { RowDataPacket } from '../db/pool.js'
import { loadConfig, type AppMode, type DatabaseConfig } from '../config.js'
import { createDatabasePool } from '../db/pool.js'
import { migrations } from '../db/schema.js'
import { runMigrations } from '../db/migrations.js'
import { runCatalogueImport } from '../catalogue/importer.js'
import { createSupabaseObjectStorage } from '../media/objectStorage.js'

interface CommandOptions {
  apply: boolean
  expectedDatabase?: string
  expectedTarget?: string
  help: boolean
}

export function parseCommandOptions(args: readonly string[]): CommandOptions {
  let apply = false
  let expectedDatabase: string | undefined
  let expectedTarget: string | undefined
  let help = false
  for (const argument of args) {
    if (argument === '--apply') {
      if (apply) throw new TypeError('Do not repeat --apply.')
      apply = true
    } else if (argument === '--help' || argument === '-h') {
      help = true
    } else if (argument.startsWith('--expected-database=')) {
      if (expectedDatabase !== undefined) throw new TypeError('Do not repeat --expected-database.')
      expectedDatabase = argument.slice('--expected-database='.length)
      if (!expectedDatabase) throw new TypeError('--expected-database must include the exact configured database name.')
    } else if (argument.startsWith('--expected-target=')) {
      if (expectedTarget !== undefined) throw new TypeError('Do not repeat --expected-target.')
      expectedTarget = argument.slice('--expected-target='.length)
      if (!/^[a-f0-9]{64}$/i.test(expectedTarget)) throw new TypeError('--expected-target must be the full SHA-256 fingerprint printed by the dry run.')
    } else {
      throw new TypeError(`Unknown catalogue import argument: ${argument}`)
    }
  }
  if (!apply && expectedDatabase !== undefined) throw new TypeError('--expected-database is only valid with --apply.')
  if (apply && expectedDatabase === undefined) throw new TypeError('--apply requires --expected-database=<exact configured database name>.')
  if (!apply && expectedTarget !== undefined) throw new TypeError('--expected-target is only valid with --apply.')
  if (apply && expectedTarget === undefined) throw new TypeError('--apply requires --expected-target=<dry-run target fingerprint>.')
  return { apply, expectedDatabase, expectedTarget, help }
}

export function databaseTargetFingerprint(database: Pick<DatabaseConfig, 'host' | 'port' | 'name'>): string {
  const identity = JSON.stringify([database.host.trim().toLowerCase(), database.port, database.name])
  return createHash('sha256').update(identity).digest('hex')
}

export function validateApplyConfiguration(
  mode: AppMode,
  configuredDatabase: string,
  expectedDatabase: string | undefined,
  configuredTarget: string,
  expectedTarget: string | undefined,
): void {
  if (mode === 'live') throw new TypeError('Catalogue import is disabled in APP_MODE=live.')
  if (!expectedDatabase || expectedDatabase !== configuredDatabase) {
    throw new TypeError('The expected database name does not match DB_NAME from the local configuration.')
  }
  if (!expectedTarget || expectedTarget !== configuredTarget) {
    throw new TypeError('The expected target fingerprint does not match the configured database server and schema.')
  }
}

function safeErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(error.code)) {
    return error.code
  }
  return error instanceof TypeError ? 'INVALID_CONFIGURATION' : 'IMPORT_FAILED'
}

export async function runImportCommand(args: readonly string[] = process.argv.slice(2)): Promise<number> {
  const options = parseCommandOptions(args)
  if (options.help) {
    process.stdout.write('Usage: npm run catalogue:import [--apply --expected-database=<exact DB_NAME> --expected-target=<dry-run SHA-256>]\n')
    process.stdout.write('Default mode is read-only. Apply requires the exact schema name and configured server fingerprint; live mode is not allowed.\n')
    return 0
  }

  const config = loadConfig()
  if (!config.database || !config.uploadsDir) throw new TypeError('Configure DATABASE_URL and an absolute UPLOADS_DIR for import staging.')
  if (options.apply && !config.supabaseStorage) {
    throw new TypeError('Configure SUPABASE_URL and SUPABASE_SECRET_KEY before uploading catalogue images.')
  }
  const targetFingerprint = databaseTargetFingerprint(config.database)
  if (options.apply) {
    validateApplyConfiguration(config.mode, config.database.name, options.expectedDatabase, targetFingerprint, options.expectedTarget)
  }

  const pool = createDatabasePool(config.database)
  try {
    const [databaseRows] = await pool.execute<Array<RowDataPacket & { database_name: string | null }>>('SELECT current_database() AS database_name')
    const activeDatabase = databaseRows[0]?.database_name
    if (activeDatabase !== config.database.name) throw new Error('The active database does not match the configured DB_NAME.')

    if (options.apply) await runMigrations(pool, migrations)
    const sourceDir = path.resolve(process.cwd(), 'Products')
    const report = await runCatalogueImport({
      pool,
      uploadsDir: config.uploadsDir,
      sourceDir,
      apply: options.apply,
      ...(config.supabaseStorage ? { mediaStorage: createSupabaseObjectStorage(config.supabaseStorage) } : {}),
      ...(options.expectedDatabase ? { expectedDatabase: options.expectedDatabase } : {}),
    })

    process.stdout.write(`${JSON.stringify({
      action: options.apply ? 'apply' : 'dry-run',
      mode: config.mode,
      database: config.database.name,
      targetFingerprint,
      report,
    }, null, 2)}\n`)
    return report.conflictProducts || report.failedProducts || report.missingStorageKeys.length || report.unresolvedStorageKeys.length ? 1 : 0
  } finally {
    await pool.end()
  }
}

const executedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : ''
if (executedPath && import.meta.url === executedPath) {
  runImportCommand().then((code) => {
    if (code !== 0) process.exitCode = code
  }).catch((error: unknown) => {
    process.stderr.write(`Catalogue import stopped (${safeErrorCode(error)}). No credentials or connection details were printed.\n`)
    process.exitCode = 1
  })
}
