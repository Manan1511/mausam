import assert from 'node:assert/strict'
import test from 'node:test'
import { compilePostgresPlaceholders, createDatabasePool } from '../server/db/pool.ts'

test('Postgres placeholders skip quoted text and SQL comments', () => {
  assert.equal(
    compilePostgresPlaceholders("SELECT ?, '?', \"?\", $$?$$ -- ?\nWHERE id = ? /* ? */"),
    "SELECT $1, '?', \"?\", $$?$$ -- ?\nWHERE id = $2 /* ? */",
  )
})

test('Postgres connection pool uses the private app schema, Supabase CA, and verified TLS', () => {
  const ca = '-----BEGIN CERTIFICATE-----\nlocal-test-ca\n-----END CERTIFICATE-----'
  const options = createDatabasePool({
    connectionString: 'postgresql://user:pass@localhost:5432/shop',
    host: 'localhost',
    port: 5432,
    user: 'user',
    password: 'pass',
    name: 'shop',
    ssl: true,
    sslCa: ca,
    schema: 'mausam',
  })

  const config = (options as unknown as { pool: { options: { connectionString: string; ssl: { ca?: string; rejectUnauthorized: boolean }; options: string } } }).pool.options
  assert.equal(config.connectionString, 'postgresql://user:pass@localhost:5432/shop')
  assert.equal(config.ssl.rejectUnauthorized, true)
  assert.equal(config.ssl.ca, ca)
  assert.match(config.options, /search_path=mausam,public/)
})
