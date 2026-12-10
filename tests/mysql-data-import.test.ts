import assert from 'node:assert/strict'
import test from 'node:test'
import type { Pool, PoolConnection } from '../server/db/pool.ts'
import { migrations } from '../server/db/schema.ts'
import { createMySqlImportPlan, runMySqlDataImport } from '../server/migration/mysqlDataImport.ts'

class ImportPool {
  schema = 'mausam'
  readonly target = new Map<string, Record<string, unknown>>()
  readonly ledger = new Map<string, { row_sha256: string; outcome: 'inserted' | 'identical' }>()

  async query<T = unknown>(sql: string): Promise<[T, undefined]> {
    if (sql.includes('information_schema.columns')) {
      return [[
        { table_name: 'users', column_name: 'id', data_type: 'character' },
        { table_name: 'users', column_name: 'email', data_type: 'character varying' },
      ] as T, undefined]
    }
    if (sql.startsWith('SELECT COUNT(*)')) return [[{ row_count: this.target.size }] as T, undefined]
    throw new Error(`Unexpected pool query: ${sql}`)
  }

  async getConnection(): Promise<PoolConnection> {
    const { target, ledger } = this
    return {
      async beginTransaction() {},
      async commit() {},
      async rollback() {},
      release() {},
      async query<T = unknown>(sql: string, values: unknown[] = []): Promise<[T, undefined]> {
        if (sql.includes('FROM migration_import_rows')) {
          const key = `${values[0]}:${values[1]}:${values[2]}`
          return [[ledger.get(key)].filter(Boolean) as T, undefined]
        }
        if (sql.startsWith('INSERT INTO "users"')) {
          const row = { id: values[0], email: values[1] }
          const key = String(row.id)
          if (target.has(key)) return [[] as T, undefined]
          target.set(key, row)
          return [[{ id: row.id }] as T, undefined]
        }
        if (sql.startsWith('SELECT "id", "email" FROM "users"')) {
          return [[target.get(String(values[0]))].filter(Boolean) as T, undefined]
        }
        if (sql.startsWith('INSERT INTO migration_import_rows')) {
          const [source, table, key, rowSha, outcome] = values.map(String)
          ledger.set(`${source}:${table}:${key}`, { row_sha256: rowSha ?? '', outcome: outcome as 'inserted' | 'identical' })
          return [{ affectedRows: 1 } as T, undefined]
        }
        throw new Error(`Unexpected connection query: ${sql}`)
      },
      async execute<T = unknown>(sql: string, values: unknown[] = []) { return this.query<T>(sql, values) },
    }
  }

  async execute<T = unknown>(sql: string, values: unknown[] = []) { return this.query<T>(sql, values) }
  async end() {}
}

const dump = (email = 'asha@example.test') => Buffer.from(
  `INSERT INTO \`users\` (\`id\`, \`email\`) VALUES ('customer-1', '${email}');`,
)

test('MySQL import plan orders records by foreign-key dependencies and rejects unknown application tables', () => {
  const contents = Buffer.from([
    "INSERT INTO `orders` (`id`, `user_id`) VALUES ('order-1', 'customer-1');",
    "INSERT INTO `users` (`id`, `email`) VALUES ('customer-1', 'asha@example.test');",
  ].join('\n'))
  const plan = createMySqlImportPlan(contents)
  assert.equal(plan.rows[0]?.table, 'users')
  assert.equal(plan.rows[1]?.table, 'orders')
  assert.throws(() => createMySqlImportPlan(Buffer.from("INSERT INTO `strange_table` (`id`) VALUES ('x');")), /unrecognized application table/i)
})

test('MySQL import is resumable and never overwrites a changed target record', async () => {
  const pool = new ImportPool()
  const first = dump()
  const imported = await runMySqlDataImport(pool as unknown as Pool, first, true)
  assert.equal(imported.insertedRows, 1)
  assert.equal(imported.conflictRows, 0)
  assert.equal(imported.targetCounts.users, 1)

  const resumed = await runMySqlDataImport(pool as unknown as Pool, first, true)
  assert.equal(resumed.resumedRows, 1)
  assert.equal(resumed.insertedRows, 0)

  const changed = await runMySqlDataImport(pool as unknown as Pool, dump('changed@example.test'), true)
  assert.equal(changed.conflictRows, 1)
  assert.equal(changed.issues[0]?.code, 'TARGET_RECORD_CONFLICT')
  assert.equal(pool.target.get('customer-1')?.email, 'asha@example.test')
})

test('MySQL import records byte-identical existing rows without replacing them', async () => {
  const pool = new ImportPool()
  pool.target.set('customer-1', { id: 'customer-1', email: 'asha@example.test' })
  const report = await runMySqlDataImport(pool as unknown as Pool, dump(), true)
  assert.equal(report.identicalRows, 1)
  assert.equal(report.conflictRows, 0)
})

test('MySQL import dry run performs schema validation without writing', async () => {
  const pool = new ImportPool()
  const report = await runMySqlDataImport(pool as unknown as Pool, dump(), false)
  assert.equal(report.dryRun, true)
  assert.equal(report.plannedRows, 1)
  assert.equal(report.insertedRows, 0)
  assert.equal(pool.target.size, 0)
  assert.equal(pool.ledger.size, 0)
})

test('data migration adds a private-schema-independent resumable row ledger', () => {
  const migration = migrations.find((item) => item.id === '0005_data_import_ledger')
  assert.ok(migration)
  assert.match(migration.source, /PRIMARY KEY \(source_sha256, table_name, record_key_sha256\)/)
  assert.match(migration.source, /CHECK \(outcome IN \('inserted', 'identical'\)\)/)
})
