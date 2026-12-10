import assert from 'node:assert/strict'
import test from 'node:test'
import { runMigrations, type Migration } from '../server/db/migrations.ts'
import { migrations } from '../server/db/schema.ts'

type MigrationRow = { checksum: string; status: 'started' | 'applied' }

class FakeDatabase {
  readonly rows = new Map<string, MigrationRow>()
  lockAcquired = false
  readonly statements: string[] = []
  readonly transactions: string[] = []

  async getConnection() {
    return {
      query: async (sql: string, values: unknown[] = []): Promise<[unknown, unknown]> => {
        this.statements.push(sql)
        if (sql.includes('pg_advisory_lock')) return [[{ pg_advisory_lock: null }], undefined]
        if (sql.includes('pg_advisory_unlock')) return [[{ pg_advisory_unlock: true }], undefined]
        if (sql.includes('SELECT checksum, status')) {
          return [[this.rows.get(String(values[0]))].filter(Boolean), undefined]
        }
        if (sql.includes('INSERT INTO schema_migrations')) {
          this.rows.set(String(values[0]), { checksum: String(values[1]), status: 'started' })
          return [{ affectedRows: 1 }, undefined]
        }
        if (sql.includes("SET status = 'applied'")) {
          const row = this.rows.get(String(values[0]))
          if (row) row.status = 'applied'
          return [{ affectedRows: 1 }, undefined]
        }
        return [{ affectedRows: 0 }, undefined]
      },
      beginTransaction: async () => { this.transactions.push('begin') },
      commit: async () => { this.transactions.push('commit') },
      rollback: async () => { this.transactions.push('rollback') },
      release: () => { this.lockAcquired = false },
    }
  }
}

test('migration runner resumes an interrupted idempotent migration and marks it applied', async () => {
  const database = new FakeDatabase()
  let attempts = 0
  const migration: Migration = {
    id: '0001_test',
    source: 'CREATE TABLE sample (id int);',
    async up() {
      attempts += 1
      if (attempts === 1) throw new Error('simulated restart')
    },
  }

  await assert.rejects(runMigrations(database as never, [migration]), /simulated restart/)
  assert.equal(database.rows.get(migration.id)?.status, 'started')
  assert.equal(database.transactions.includes('rollback'), true)
  await runMigrations(database as never, [migration])
  assert.equal(attempts, 2)
  assert.equal(database.rows.get(migration.id)?.status, 'applied')
  assert.equal(database.transactions.filter((state) => state === 'commit').length, 1)
  assert.equal(database.statements.some((sql) => /CREATE SCHEMA IF NOT EXISTS "mausam"/.test(sql)), true)
  assert.equal(database.statements.some((sql) => sql.includes('GET_LOCK')), false)
})

test('migration runner refuses an edited migration after its checksum is recorded', async () => {
  const database = new FakeDatabase()
  const migration: Migration = { id: '0001_test', source: 'CREATE TABLE a (id int);', async up() {} }
  await runMigrations(database as never, [migration])
  await assert.rejects(
    runMigrations(database as never, [{ ...migration, source: 'DROP TABLE a;' }]),
    /checksum mismatch/i,
  )
})

test('catalogue migration only adds gallery, derivative, and import-ledger tables and safely resumes DDL', async () => {
  const migration = migrations.find((candidate) => candidate.id === '0004_product_image_galleries_and_catalogue_imports')
  assert.ok(migration)
  const statements: string[] = []
  const createdTables = new Set<string>()
  let failOnSecondDdl = true
  const connection = {
    query: async (sql: string) => {
      statements.push(sql)
      if (sql.includes('CREATE TABLE')) {
        if (failOnSecondDdl && statements.filter((statement) => statement.includes('CREATE TABLE')).length === 2) {
          failOnSecondDdl = false
          throw new Error('simulated interruption between DDL statements')
        }
        const table = sql.match(/CREATE TABLE IF NOT EXISTS\s+([a-z_]+)/i)?.[1]
        if (table) createdTables.add(table)
      }
      return [{ affectedRows: 1 }, undefined] as const
    },
    release() {},
  }

  await assert.rejects(migration.up(connection as never), /simulated interruption/)
  await migration.up(connection as never)
  assert.deepEqual([...createdTables].sort(), ['catalogue_imports', 'media_derivatives', 'product_images'])
  assert.equal(statements.filter((statement) => statement.includes('CREATE TABLE')).every((statement) => statement.includes('IF NOT EXISTS')), true)
  assert.match(migration.source, /FOREIGN KEY \(media_id\).*ON DELETE RESTRICT/s)
  assert.match(migration.source, /CONSTRAINT uq_product_images_product_position UNIQUE/)
  assert.match(migration.source, /CONSTRAINT uq_catalogue_imports_namespace_source UNIQUE/)
  assert.ok(statements.some((sql) => /CREATE INDEX IF NOT EXISTS idx_product_images_media/.test(sql)))
})

test('commerce schemas use PostgreSQL DDL, separate idempotent indexes, and updated_at triggers', () => {
  const initial = migrations.find((candidate) => candidate.id === '0001_initial_commerce_schema')
  assert.ok(initial)
  assert.doesNotMatch(initial.source, /ENGINE=InnoDB|DATETIME\(|UNSIGNED|TINYINT|MEDIUMTEXT|UNIQUE KEY|\bKEY\s+idx_/i)
  assert.match(initial.source, /stock_quantity INTEGER NOT NULL DEFAULT 0/)
  assert.match(initial.source, /CREATE INDEX IF NOT EXISTS idx_products_visibility/)
  assert.match(initial.source, /CREATE OR REPLACE FUNCTION mausam_set_updated_at/)
  assert.match(initial.source, /CREATE TRIGGER .*updated_at/)
})

test('updated_at trigger function pins its search path in a follow-up migration', async () => {
  const migration = migrations.find((candidate) => candidate.id === '0006_lock_updated_at_function_search_path')
  assert.ok(migration)
  const statements: string[] = []
  await migration.up({
    async query(sql) {
      statements.push(sql)
      return [[], undefined]
    },
  } as never)
  assert.equal(statements.length, 1)
  assert.match(statements[0] ?? '', /SET search_path = pg_catalog/i)
})
