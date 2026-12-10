import { Pool as PgPool, type PoolClient, type PoolConfig, type QueryResult } from 'pg'
import type { DatabaseConfig } from '../config.js'

export interface RowDataPacket {
  [column: string]: unknown
}

export interface ResultSetHeader {
  affectedRows: number
}

type QueryPayload = RowDataPacket[] | ResultSetHeader
type QueryTuple<T> = [T, undefined]

export interface PoolConnection {
  query<T = RowDataPacket[]>(sql: string, values?: unknown[]): Promise<QueryTuple<T>>
  execute<T = RowDataPacket[]>(sql: string, values?: unknown[]): Promise<QueryTuple<T>>
  beginTransaction(): Promise<void>
  commit(): Promise<void>
  rollback(): Promise<void>
  release(): void
}

export interface Pool {
  schema: string
  query<T = RowDataPacket[]>(sql: string, values?: unknown[]): Promise<QueryTuple<T>>
  execute<T = RowDataPacket[]>(sql: string, values?: unknown[]): Promise<QueryTuple<T>>
  getConnection(): Promise<PoolConnection>
  end(): Promise<void>
}

export function compilePostgresPlaceholders(sql: string): string {
  let output = ''
  let parameter = 0
  let state: 'normal' | 'single' | 'double' | 'line-comment' | 'block-comment' | 'dollar-quote' = 'normal'
  let dollarDelimiter = ''

  for (let index = 0; index < sql.length; index += 1) {
    const current = sql[index] ?? ''
    const next = sql[index + 1] ?? ''

    if (state === 'normal') {
      if (current === "'") state = 'single'
      else if (current === '"') state = 'double'
      else if (current === '-' && next === '-') state = 'line-comment'
      else if (current === '/' && next === '*') state = 'block-comment'
      else if (current === '$') {
        const match = sql.slice(index).match(/^\$[a-zA-Z_][a-zA-Z\d_]*\$|^\$\$/)
        if (match) {
          dollarDelimiter = match[0]
          state = 'dollar-quote'
          output += dollarDelimiter
          index += dollarDelimiter.length - 1
          continue
        }
      } else if (current === '?') {
        parameter += 1
        output += `$${parameter}`
        continue
      }
      output += current
      continue
    }

    output += current
    if (state === 'single' && current === "'") {
      if (next === "'") {
        output += next
        index += 1
      } else {
        state = 'normal'
      }
    } else if (state === 'double' && current === '"') {
      if (next === '"') {
        output += next
        index += 1
      } else {
        state = 'normal'
      }
    } else if (state === 'line-comment' && current === '\n') {
      state = 'normal'
    } else if (state === 'block-comment' && current === '*' && next === '/') {
      output += next
      index += 1
      state = 'normal'
    } else if (state === 'dollar-quote' && sql.startsWith(dollarDelimiter, index)) {
      const remainingDelimiterLength = dollarDelimiter.length - 1
      output += sql.slice(index + 1, index + 1 + remainingDelimiterLength)
      index += remainingDelimiterLength
      state = 'normal'
      dollarDelimiter = ''
    }
  }

  return output
}

export function createPgPoolOptions(config: DatabaseConfig): PoolConfig {
  if (!/^[a-z_][a-z\d_]*$/i.test(config.schema)) throw new TypeError('DB_SCHEMA must be a simple PostgreSQL schema name.')
  return {
    connectionString: config.connectionString,
    max: 8,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
    ...(config.ssl ? {
      ssl: {
        rejectUnauthorized: true,
        ...(config.sslCa ? { ca: config.sslCa } : {}),
      },
    } : {}),
    options: `-c search_path=${config.schema},public`,
    application_name: 'mausam-artwork-storefront',
  }
}

function normalizeResult<T>(result: QueryResult): QueryTuple<T> {
  const statement = result.command.toUpperCase()
  const payload: QueryPayload = statement === 'SELECT' || statement === 'SHOW' || statement === 'EXPLAIN' || result.fields.length > 0
    ? result.rows as RowDataPacket[]
    : { affectedRows: result.rowCount ?? 0 }
  return [payload as T, undefined]
}

async function runQuery<T>(client: Pick<PoolClient, 'query'> | PgPool, sql: string, values: unknown[] = []): Promise<QueryTuple<T>> {
  const result = await client.query(compilePostgresPlaceholders(sql), values)
  return normalizeResult<T>(result)
}

class Connection implements PoolConnection {
  constructor(private readonly client: PoolClient) {}

  query<T = RowDataPacket[]>(sql: string, values: unknown[] = []): Promise<QueryTuple<T>> {
    return runQuery<T>(this.client, sql, values)
  }

  execute<T = RowDataPacket[]>(sql: string, values: unknown[] = []): Promise<QueryTuple<T>> {
    return this.query<T>(sql, values)
  }

  async beginTransaction(): Promise<void> {
    await this.client.query('BEGIN')
  }

  async commit(): Promise<void> {
    await this.client.query('COMMIT')
  }

  async rollback(): Promise<void> {
    await this.client.query('ROLLBACK')
  }

  release(): void {
    this.client.release()
  }
}

class DatabasePool implements Pool {
  private readonly pool: PgPool
  readonly schema: string

  constructor(config: DatabaseConfig) {
    this.schema = config.schema
    this.pool = new PgPool(createPgPoolOptions(config))
  }

  query<T = RowDataPacket[]>(sql: string, values: unknown[] = []): Promise<QueryTuple<T>> {
    return runQuery<T>(this.pool, sql, values)
  }

  execute<T = RowDataPacket[]>(sql: string, values: unknown[] = []): Promise<QueryTuple<T>> {
    return this.query<T>(sql, values)
  }

  async getConnection(): Promise<PoolConnection> {
    return new Connection(await this.pool.connect())
  }

  async end(): Promise<void> {
    await this.pool.end()
  }
}

export function createDatabasePool(config: DatabaseConfig): Pool {
  return new DatabasePool(config)
}
