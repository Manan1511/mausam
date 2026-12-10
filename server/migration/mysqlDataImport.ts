import { createHash } from 'node:crypto'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'
import { parseMySqlDump, type MySqlInsertRows } from './mysqlDump.js'

const IMPORT_ORDER = [
  'users', 'sessions', 'user_tokens', 'addresses', 'media', 'products', 'product_variants',
  'carts', 'cart_lines', 'orders', 'order_items', 'checkout_attempts', 'payment_records',
  'inventory_reservations', 'inventory_movements', 'refund_records', 'refund_restock_items',
  'guest_order_tokens', 'webhook_events', 'content_records', 'site_settings', 'newsletter_subscriptions',
  'audit_log', 'background_jobs', 'email_outbox', 'auth_rate_limits', 'product_images',
  'media_derivatives', 'catalogue_imports',
] as const

const PRIMARY_KEYS: Readonly<Record<string, readonly string[]>> = {
  users: ['id'], sessions: ['id'], user_tokens: ['id'], addresses: ['id'], media: ['id'], products: ['id'],
  product_variants: ['id'], carts: ['id'], cart_lines: ['cart_id', 'variant_id'], orders: ['id'],
  order_items: ['id'], checkout_attempts: ['id'], payment_records: ['id'], inventory_reservations: ['id'],
  inventory_movements: ['id'], refund_records: ['id'], refund_restock_items: ['id'], guest_order_tokens: ['id'],
  webhook_events: ['event_id'], content_records: ['content_key'], site_settings: ['setting_key'],
  newsletter_subscriptions: ['id'], audit_log: ['id'], background_jobs: ['id'], email_outbox: ['id'],
  auth_rate_limits: ['key_hash'], product_images: ['id'], media_derivatives: ['id'], catalogue_imports: ['id'],
}

interface TargetColumn extends RowDataPacket {
  table_name: string
  column_name: string
  data_type: string
}

interface ImportLedgerRow extends RowDataPacket {
  row_sha256: string
  outcome: 'inserted' | 'identical'
}

export interface MySqlImportIssue {
  table: string
  recordKeySha256: string
  code: string
}

export interface MySqlImportReport {
  sourceSha256: string
  dryRun: boolean
  parsedStatements: number
  plannedRows: number
  insertedRows: number
  identicalRows: number
  resumedRows: number
  conflictRows: number
  ignoredStatements: number
  tableCounts: Record<string, number>
  targetCounts: Record<string, number | null>
  issues: MySqlImportIssue[]
}

interface PlannedRow {
  table: string
  columns: string[]
  values: Array<string | null>
  keyColumns: string[]
  keyValues: Array<string | null>
  keySha256: string
  rowSha256: string
}

function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex')
}

function stableValue(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) return 'invalid-date'
    return value.toISOString()
  }
  if (typeof value === 'number' || typeof value === 'bigint') return String(value)
  if (typeof value === 'boolean') return value ? '1' : '0'
  return String(value)
}

function stableColumnValue(value: unknown, dataType: string | undefined): string | null {
  const normalized = stableValue(value)
  return dataType === 'character' && normalized !== null ? normalized.replace(/\s+$/, '') : normalized
}

function mysqlDatetimeToUtc(value: string): Date {
  if (/^0000-00-00(?:[ T]00:00:00(?:\.0+)?)?$/.test(value)) throw new TypeError('zero_datetime')
  const normalized = value.includes('T') ? value : value.replace(' ', 'T')
  const withZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized) ? normalized : `${normalized}Z`
  const date = new Date(withZone)
  if (!Number.isFinite(date.getTime())) throw new TypeError('invalid_datetime')
  return date
}

function valueForTarget(value: string | null, column: string, dataType: string): unknown {
  if (value === null) return null
  if (dataType === 'timestamp with time zone' || dataType === 'timestamp without time zone') {
    return mysqlDatetimeToUtc(value)
  }
  if (dataType === 'date') {
    if (/^0000-00-00$/.test(value)) throw new TypeError('zero_date')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new TypeError('invalid_date')
  }
  if (dataType === 'boolean' && (value === '0' || value === '1')) return value === '1'
  return value
}

function hashRow(columns: readonly string[], values: readonly (string | null)[]): string {
  return sha256(JSON.stringify(columns.map((column, index) => [column, values[index] ?? null])))
}

function planRows(parsed: readonly MySqlInsertRows[]): {
  rows: PlannedRow[]
  tableCounts: Record<string, number>
  ignoredStatements: number
} {
  const allowed = new Set<string>(IMPORT_ORDER)
  const order = new Map<string, number>(IMPORT_ORDER.map((table, index) => [table, index]))
  const rows: PlannedRow[] = []
  const tableCounts: Record<string, number> = {}
  let ignoredStatements = 0

  for (const statement of parsed) {
    if (statement.table === 'schema_migrations') {
      ignoredStatements += 1
      continue
    }
    if (!allowed.has(statement.table)) throw new TypeError(`The SQL dump contains an unrecognized application table: ${statement.table}`)
    const keyColumns = PRIMARY_KEYS[statement.table]
    if (!keyColumns) throw new TypeError(`No import primary key is defined for table: ${statement.table}`)
    const columnIndexes = new Map(statement.columns.map((column, index) => [column, index]))
    if (keyColumns.some((column) => !columnIndexes.has(column))) {
      throw new TypeError(`The MySQL dump is missing the primary key column for table: ${statement.table}`)
    }
    for (const values of statement.rows) {
      const keyValues = keyColumns.map((column) => values[columnIndexes.get(column) ?? -1] ?? null)
      if (keyValues.some((value) => value === null)) throw new TypeError(`The MySQL dump has a NULL primary key in table: ${statement.table}`)
      const keySha256 = sha256(JSON.stringify(keyValues))
      rows.push({
        table: statement.table,
        columns: statement.columns,
        values,
        keyColumns: [...keyColumns],
        keyValues,
        keySha256,
        rowSha256: hashRow(statement.columns, values),
      })
      tableCounts[statement.table] = (tableCounts[statement.table] ?? 0) + 1
    }
  }

  rows.sort((left, right) => (order.get(left.table) ?? Number.MAX_SAFE_INTEGER) - (order.get(right.table) ?? Number.MAX_SAFE_INTEGER))
  return { rows, tableCounts, ignoredStatements }
}

function resultRows<T>(result: unknown): T[] {
  return Array.isArray(result) ? result as T[] : []
}

function safeSqlState(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' && /^[0-9A-Z]{5}$/.test(error.code)) {
    return error.code
  }
  return 'IMPORT_ROW_FAILED'
}

async function readTargetColumns(pool: Pool): Promise<Map<string, Map<string, string>>> {
  const [result] = await pool.query<TargetColumn[]>(
    'SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = ? ORDER BY table_name, ordinal_position',
    [pool.schema],
  )
  const tables = new Map<string, Map<string, string>>()
  for (const column of resultRows<TargetColumn>(result)) {
    const columns = tables.get(column.table_name) ?? new Map<string, string>()
    columns.set(column.column_name, column.data_type)
    tables.set(column.table_name, columns)
  }
  return tables
}

async function readTargetCounts(pool: Pool, tables: readonly string[], available: Map<string, Map<string, string>>): Promise<Record<string, number | null>> {
  const counts: Record<string, number | null> = {}
  for (const table of tables) {
    if (!available.has(table)) {
      counts[table] = null
      continue
    }
    const [result] = await pool.query<Array<RowDataPacket & { row_count: string | number }>>(
      `SELECT COUNT(*) AS row_count FROM ${quoteIdentifier(table)}`,
    )
    const rowCount = resultRows<RowDataPacket & { row_count: string | number }>(result)[0]?.row_count
    counts[table] = rowCount === undefined ? null : Number(rowCount)
  }
  return counts
}

function quoteIdentifier(value: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/i.test(value)) throw new TypeError('Unsafe SQL identifier in MySQL import.')
  return `"${value}"`
}

function valuesMatch(existing: RowDataPacket | undefined, row: PlannedRow, columns: Map<string, string>): boolean {
  if (!existing) return false
  return row.columns.every((column, index) => {
    try {
      const expected = valueForTarget(row.values[index] ?? null, column, columns.get(column) ?? 'text')
      return stableColumnValue(existing[column], columns.get(column)) === stableColumnValue(expected, columns.get(column))
    } catch {
      return false
    }
  })
}

async function importRow(
  connection: PoolConnection,
  row: PlannedRow,
  sourceSha256: string,
  targetColumns: Map<string, Map<string, string>>,
): Promise<'inserted' | 'identical' | 'resumed' | MySqlImportIssue> {
  const columns = targetColumns.get(row.table)
  if (!columns || !columns.has(row.columns[0] ?? '') || row.columns.some((column) => !columns.has(column))) {
    return { table: row.table, recordKeySha256: row.keySha256, code: 'TARGET_SCHEMA_MISMATCH' }
  }
  let convertedValues: unknown[]
  try {
    convertedValues = row.values.map((value, index) => valueForTarget(value, row.columns[index] ?? '', columns.get(row.columns[index] ?? '') ?? 'text'))
  } catch (error) {
    return { table: row.table, recordKeySha256: row.keySha256, code: error instanceof TypeError ? error.message : 'INVALID_VALUE' }
  }

  await connection.beginTransaction()
  try {
    const [ledgerResult] = await connection.query<ImportLedgerRow[]>(
      'SELECT row_sha256, outcome FROM migration_import_rows WHERE source_sha256 = ? AND table_name = ? AND record_key_sha256 = ? FOR UPDATE',
      [sourceSha256, row.table, row.keySha256],
    )
    const ledger = resultRows<ImportLedgerRow>(ledgerResult)[0]
    if (ledger) {
      if (ledger.row_sha256 !== row.rowSha256) {
        await connection.rollback()
        return { table: row.table, recordKeySha256: row.keySha256, code: 'SOURCE_ROW_CHANGED' }
      }
      await connection.commit()
      return 'resumed'
    }

    const insertColumns = row.columns.map(quoteIdentifier).join(', ')
    const placeholders = row.columns.map(() => '?').join(', ')
    const keySql = row.keyColumns.map((column) => `${quoteIdentifier(column)} = ?`).join(' AND ')
    const keyProjection = row.keyColumns.map(quoteIdentifier).join(', ')
    const [insertResult] = await connection.query<RowDataPacket[]>(
      `INSERT INTO ${quoteIdentifier(row.table)} (${insertColumns}) VALUES (${placeholders}) ON CONFLICT DO NOTHING RETURNING ${keyProjection}`,
      convertedValues,
    )
    let outcome: 'inserted' | 'identical' = 'inserted'
    if (!resultRows(insertResult).length) {
      const [existingResult] = await connection.query<RowDataPacket[]>(
        `SELECT ${insertColumns} FROM ${quoteIdentifier(row.table)} WHERE ${keySql} LIMIT 1`,
        row.keyValues.map((value, index) => valueForTarget(value, row.keyColumns[index] ?? '', columns.get(row.keyColumns[index] ?? '') ?? 'text')),
      )
      if (!valuesMatch(resultRows<RowDataPacket>(existingResult)[0], row, columns)) {
        await connection.rollback()
        return { table: row.table, recordKeySha256: row.keySha256, code: 'TARGET_RECORD_CONFLICT' }
      }
      outcome = 'identical'
    }
    await connection.query(
      'INSERT INTO migration_import_rows (source_sha256, table_name, record_key_sha256, row_sha256, outcome) VALUES (?, ?, ?, ?, ?)',
      [sourceSha256, row.table, row.keySha256, row.rowSha256, outcome],
    )
    await connection.commit()
    return outcome
  } catch (error) {
    await connection.rollback().catch(() => undefined)
    return { table: row.table, recordKeySha256: row.keySha256, code: safeSqlState(error) }
  }
}

export function mysqlDumpSha256(contents: Buffer): string {
  return sha256(contents)
}

export function createMySqlImportPlan(contents: Buffer): {
  sourceSha256: string
  parsedStatements: number
  tableCounts: Record<string, number>
  plannedRows: number
  ignoredStatements: number
  rows: PlannedRow[]
} {
  const dump = new TextDecoder('utf-8', { fatal: true }).decode(contents)
  const parsed = parseMySqlDump(dump)
  const plan = planRows(parsed)
  if (plan.rows.length === 0) throw new TypeError('The SQL export contains no supported application records.')
  return {
    sourceSha256: mysqlDumpSha256(contents),
    parsedStatements: parsed.length,
    tableCounts: plan.tableCounts,
    plannedRows: plan.rows.length,
    ignoredStatements: plan.ignoredStatements,
    rows: plan.rows,
  }
}

export async function runMySqlDataImport(pool: Pool, contents: Buffer, apply: boolean): Promise<MySqlImportReport> {
  const plan = createMySqlImportPlan(contents)
  const report: MySqlImportReport = {
    sourceSha256: plan.sourceSha256,
    dryRun: !apply,
    parsedStatements: plan.parsedStatements,
    plannedRows: plan.plannedRows,
    insertedRows: 0,
    identicalRows: 0,
    resumedRows: 0,
    conflictRows: 0,
    ignoredStatements: plan.ignoredStatements,
    tableCounts: plan.tableCounts,
    targetCounts: {},
    issues: [],
  }
  const targetColumns = await readTargetColumns(pool)
  for (const table of Object.keys(plan.tableCounts)) {
    if (!targetColumns.has(table)) report.issues.push({ table, recordKeySha256: '', code: 'TARGET_TABLE_MISSING' })
  }
  if (!apply) {
    for (const row of plan.rows) {
      const columns = targetColumns.get(row.table)
      if (columns && row.columns.some((column) => !columns.has(column))) {
        report.issues.push({ table: row.table, recordKeySha256: row.keySha256, code: 'TARGET_SCHEMA_MISMATCH' })
      }
    }
    report.targetCounts = await readTargetCounts(pool, Object.keys(plan.tableCounts), targetColumns)
    report.conflictRows = report.issues.length
    return report
  }
  if (report.issues.length) {
    report.targetCounts = await readTargetCounts(pool, Object.keys(plan.tableCounts), targetColumns)
    report.conflictRows = report.issues.length
    return report
  }

  for (const row of plan.rows) {
    const connection = await pool.getConnection()
    let outcome: Awaited<ReturnType<typeof importRow>>
    try {
      outcome = await importRow(connection, row, plan.sourceSha256, targetColumns)
    } finally {
      connection.release()
    }
    if (outcome === 'inserted') report.insertedRows += 1
    else if (outcome === 'identical') report.identicalRows += 1
    else if (outcome === 'resumed') report.resumedRows += 1
    else report.issues.push(outcome)
  }
  report.targetCounts = await readTargetCounts(pool, Object.keys(plan.tableCounts), targetColumns)
  report.conflictRows = report.issues.length
  return report
}
