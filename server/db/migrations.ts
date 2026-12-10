import { decideMigration, migrationChecksum, type ExistingMigration } from './migration-ledger.js'

export interface MigrationConnection {
  query(sql: string, values?: unknown[]): Promise<[unknown, unknown]>
  beginTransaction(): Promise<void>
  commit(): Promise<void>
  rollback(): Promise<void>
  release(): void
}

export interface MigrationDatabase {
  schema?: string
  getConnection(): Promise<MigrationConnection>
}

export interface Migration {
  id: string
  source: string
  up(connection: MigrationConnection): Promise<void>
}

const MIGRATION_LOCK_KEY = 1196576845

async function rows<T>(connection: MigrationConnection, sql: string, values: unknown[] = []): Promise<T[]> {
  const [result] = await connection.query(sql, values)
  return Array.isArray(result) ? result as T[] : []
}

export async function runMigrations(database: MigrationDatabase, migrations: readonly Migration[]): Promise<void> {
  const schema = database.schema ?? 'mausam'
  if (!/^[a-z_][a-z\d_]*$/i.test(schema)) throw new TypeError('DB_SCHEMA must be a simple PostgreSQL schema name.')
  const connection = await database.getConnection()
  let lockHeld = false

  try {
    await connection.query(`SELECT pg_advisory_lock(${MIGRATION_LOCK_KEY}, 1)`)
    lockHeld = true
    await connection.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`)
    await connection.query(`REVOKE ALL ON SCHEMA "${schema}" FROM PUBLIC`)
    await connection.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON SCHEMA "${schema}" FROM anon';
      END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'REVOKE ALL ON SCHEMA "${schema}" FROM authenticated';
      END IF;
    END $$`)

    await connection.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        migration_id VARCHAR(100) NOT NULL PRIMARY KEY,
        checksum CHAR(64) NOT NULL,
        status VARCHAR(12) NOT NULL CHECK (status IN ('started', 'applied')),
        started_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        applied_at TIMESTAMPTZ(3) NULL
      )
    `)

    for (const migration of migrations) {
      if (!/^[0-9]{4}_[a-z0-9_]+$/.test(migration.id)) {
        throw new TypeError(`Invalid migration identifier: ${migration.id}`)
      }
      const checksum = migrationChecksum(migration.source)
      const existingRows = await rows<{ checksum: string; status: ExistingMigration['status'] }>(
        connection,
        'SELECT checksum, status FROM schema_migrations WHERE migration_id = ? LIMIT 1',
        [migration.id],
      )
      const existing = existingRows[0] ?? null
      const decision = decideMigration(existing, checksum)

      if (decision === 'skip') continue
      if (decision === 'apply') {
        await connection.query(
          "INSERT INTO schema_migrations (migration_id, checksum, status) VALUES (?, ?, 'started')",
          [migration.id, checksum],
        )
      }

      await connection.beginTransaction()
      try {
        await migration.up(connection)
        await connection.query(
          "UPDATE schema_migrations SET status = 'applied', applied_at = CURRENT_TIMESTAMP(3) WHERE migration_id = ? AND checksum = ?",
          [migration.id, checksum],
        )
        await connection.commit()
      } catch (error) {
        await connection.rollback()
        throw error
      }
    }
  } finally {
    try {
      if (lockHeld) await connection.query(`SELECT pg_advisory_unlock(${MIGRATION_LOCK_KEY}, 1)`)
    } finally {
      connection.release()
    }
  }
}
