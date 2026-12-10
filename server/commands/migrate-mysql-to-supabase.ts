import 'dotenv/config'
import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { RowDataPacket } from '../db/pool.js'
import { loadConfig, type AppMode, type DatabaseConfig } from '../config.js'
import { createDatabasePool } from '../db/pool.js'
import { migrations } from '../db/schema.js'
import { runMigrations } from '../db/migrations.js'
import { runMySqlDataImport } from '../migration/mysqlDataImport.js'
import { runSupabaseMediaImport } from '../migration/mediaImport.js'
import { createSupabaseObjectStorage } from '../media/objectStorage.js'

export interface MigrationCommandOptions {
  dumpPath: string
  uploadsPath: string
  apply: boolean
  expectedDatabase?: string
  expectedTarget?: string
  confirmCutover: boolean
  help: boolean
}

export function parseMigrationCommandOptions(args: readonly string[]): MigrationCommandOptions {
  let dumpPath = ''
  let uploadsPath = ''
  let apply = false
  let expectedDatabase: string | undefined
  let expectedTarget: string | undefined
  let confirmCutover = false
  let help = false
  for (const argument of args) {
    if (argument === '--apply') {
      if (apply) throw new TypeError('Do not repeat --apply.')
      apply = true
    } else if (argument === '--confirm-cutover') {
      if (confirmCutover) throw new TypeError('Do not repeat --confirm-cutover.')
      confirmCutover = true
    } else if (argument === '--help' || argument === '-h') {
      help = true
    } else if (argument.startsWith('--dump=')) {
      if (dumpPath) throw new TypeError('Do not repeat --dump.')
      dumpPath = argument.slice('--dump='.length)
    } else if (argument.startsWith('--uploads-source=')) {
      if (uploadsPath) throw new TypeError('Do not repeat --uploads-source.')
      uploadsPath = argument.slice('--uploads-source='.length)
    } else if (argument.startsWith('--expected-database=')) {
      if (expectedDatabase !== undefined) throw new TypeError('Do not repeat --expected-database.')
      expectedDatabase = argument.slice('--expected-database='.length)
    } else if (argument.startsWith('--expected-target=')) {
      if (expectedTarget !== undefined) throw new TypeError('Do not repeat --expected-target.')
      expectedTarget = argument.slice('--expected-target='.length)
    } else {
      throw new TypeError(`Unknown migration import option: ${argument}`)
    }
  }
  if (help) return { dumpPath, uploadsPath, apply, expectedDatabase, expectedTarget, confirmCutover, help }
  if (!dumpPath || !uploadsPath) throw new TypeError('Provide both --dump=<phpMyAdmin.sql> and --uploads-source=<copied uploads directory>.')
  if (apply && !expectedDatabase) throw new TypeError('--apply requires --expected-database=<exact Supabase database name>.')
  if (apply && !expectedTarget) throw new TypeError('--apply requires --expected-target=<dry-run SHA-256 fingerprint>.')
  if (!apply && (expectedDatabase !== undefined || expectedTarget !== undefined || confirmCutover)) {
    throw new TypeError('Apply-only confirmation options cannot be used in dry-run mode.')
  }
  return { dumpPath, uploadsPath, apply, expectedDatabase, expectedTarget, confirmCutover, help }
}

export function supabaseTargetFingerprint(database: Pick<DatabaseConfig, 'host' | 'port' | 'name' | 'schema'>): string {
  return createHash('sha256')
    .update(JSON.stringify([database.host.trim().toLowerCase(), database.port, database.name, database.schema]))
    .digest('hex')
}

export function validateMigrationTarget(
  mode: AppMode,
  databaseName: string,
  actualTarget: string,
  options: Pick<MigrationCommandOptions, 'apply' | 'expectedDatabase' | 'expectedTarget' | 'confirmCutover'>,
): void {
  if (!options.apply) return
  if (mode === 'preview') throw new TypeError('Set APP_MODE=test for staging imports or APP_MODE=live for a controlled production cutover.')
  if (!options.expectedDatabase || options.expectedDatabase !== databaseName) {
    throw new TypeError('The expected database name does not match the configured Supabase database.')
  }
  if (!options.expectedTarget || options.expectedTarget !== actualTarget) {
    throw new TypeError('The target fingerprint does not match this Supabase host, database, and schema.')
  }
  if (mode === 'live' && !options.confirmCutover) {
    throw new TypeError('Live imports require --confirm-cutover after checkout and customer/admin writes are paused.')
  }
}

function safeErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(error.code)) {
    return error.code
  }
  return error instanceof TypeError ? 'INVALID_CONFIGURATION' : 'MIGRATION_IMPORT_FAILED'
}

export async function runMySqlToSupabaseCommand(args: readonly string[] = process.argv.slice(2)): Promise<number> {
  const options = parseMigrationCommandOptions(args)
  if (options.help) {
    process.stdout.write('Usage: npm run migration:mysql-to-supabase -- --dump=<phpMyAdmin.sql> --uploads-source=<copied UPLOADS_DIR> [--apply --expected-database=<name> --expected-target=<SHA-256> [--confirm-cutover]]\n')
    process.stdout.write('Without --apply, this command is read-only. Live mode also requires --confirm-cutover after all writes and checkout are paused.\n')
    return 0
  }

  const config = loadConfig()
  if (!config.database) throw new TypeError('Configure DATABASE_URL for the dedicated Supabase PostgreSQL project.')
  if (options.apply && !config.supabaseStorage) throw new TypeError('Configure SUPABASE_URL and SUPABASE_SECRET_KEY before applying media uploads.')
  const dumpPath = path.resolve(options.dumpPath)
  const uploadsPath = path.resolve(options.uploadsPath)
  const [dumpInfo, uploadsInfo] = await Promise.all([stat(dumpPath), stat(uploadsPath)])
  if (!dumpInfo.isFile()) throw new TypeError('--dump must point to a regular SQL export file.')
  if (!uploadsInfo.isDirectory()) throw new TypeError('--uploads-source must point to the copied UPLOADS_DIR directory.')
  if (dumpInfo.size > 512 * 1024 * 1024) throw new RangeError('The SQL export exceeds the 512 MiB import limit.')
  const dump = await readFile(dumpPath)
  const targetFingerprint = supabaseTargetFingerprint(config.database)
  validateMigrationTarget(config.mode, config.database.name, targetFingerprint, options)

  const pool = createDatabasePool(config.database)
  try {
    const [databaseRows] = await pool.query<Array<RowDataPacket & { database_name: string; schema_name: string }>>(
      'SELECT current_database() AS database_name, current_schema() AS schema_name',
    )
    const activeDatabase = databaseRows[0]?.database_name
    const activeSchema = databaseRows[0]?.schema_name
    if (activeDatabase !== config.database.name || activeSchema !== config.database.schema) {
      throw new Error('The active database or schema does not match the configured Supabase target.')
    }
    if (options.apply) await runMigrations(pool, migrations)

    const data = await runMySqlDataImport(pool, dump, options.apply)
    let media = null
    if (data.conflictRows === 0) {
      media = await runSupabaseMediaImport(
        pool,
        uploadsPath,
        config.supabaseStorage ? createSupabaseObjectStorage(config.supabaseStorage) : null,
        options.apply,
      )
    }
    const report = {
      action: options.apply ? 'apply' : 'dry-run',
      mode: config.mode,
      database: config.database.name,
      schema: config.database.schema,
      targetFingerprint,
      data,
      media,
    }
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
    const mediaProblems = media && (media.missingFiles.length > 0 || media.conflicts.length > 0 || media.issues.length > 0)
    return data.conflictRows || mediaProblems ? 1 : 0
  } finally {
    await pool.end()
  }
}

const executedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : ''
if (executedPath && import.meta.url === executedPath) {
  runMySqlToSupabaseCommand().then((code) => {
    if (code !== 0) process.exitCode = code
  }).catch((error: unknown) => {
    process.stderr.write(`MySQL to Supabase import stopped (${safeErrorCode(error)}). Credentials and connection details were not printed.\n`)
    process.exitCode = 1
  })
}
