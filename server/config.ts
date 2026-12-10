import path from 'node:path'
import { readFileSync } from 'node:fs'

export type AppMode = 'preview' | 'test' | 'live'

export interface DatabaseConfig {
  connectionString: string
  host: string
  port: number
  user: string
  password: string
  name: string
  ssl: boolean
  sslCa?: string
  schema: string
}

export interface SupabaseStorageConfig {
  url: string
  secretKey: string
  bucket: string
}

export interface RuntimeConfig {
  mode: AppMode
  port: number
  trustProxyHops: number
  publicOrigin: string
  database: DatabaseConfig | null
  supabaseStorage: SupabaseStorageConfig | null
  uploadsDir: string | null
  sessionSecret: string | null
  jobRunnerSecret: string | null
  adminBootstrap: { email: string; password: string } | null
  razorpay: { keyId: string; keySecret: string; webhookSecret: string } | null
  smtp: { host: string; port: number; user: string; password: string; from: string } | null
}

type Environment = Record<string, string | undefined>

export function parseAppMode(value: string | undefined): AppMode {
  const normalized = value?.trim() || 'preview'
  if (normalized === 'preview' || normalized === 'test' || normalized === 'live') return normalized
  throw new TypeError('APP_MODE must be one of: preview, test, live.')
}

export function parseListenPort(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return 3000
  if (!/^\d+$/.test(value)) throw new RangeError('PORT must be an integer between 1 and 65535.')
  const port = Number(value)
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    throw new RangeError('PORT must be an integer between 1 and 65535.')
  }
  return port
}

function parseTrustProxyHops(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return 0
  if (!/^\d+$/.test(value)) throw new RangeError('TRUST_PROXY_HOPS must be a non-negative integer.')
  const hops = Number(value)
  if (!Number.isSafeInteger(hops) || hops > 10) {
    throw new RangeError('TRUST_PROXY_HOPS must be a non-negative integer no greater than 10.')
  }
  return hops
}

function required(environment: Environment, name: string): string {
  const value = environment[name]?.trim()
  if (!value) throw new TypeError(`${name} is required for this application mode.`)
  return value
}

function optionalGroup(environment: Environment, names: string[]): string[] | null {
  const values = names.map((name) => environment[name]?.trim() ?? '')
  if (values.every((value) => !value)) return null
  if (values.some((value) => !value)) {
    throw new TypeError(`Configure all of these together: ${names.join(', ')}.`)
  }
  return values
}

function parseDatabase(environment: Environment): DatabaseConfig | null {
  const urlValue = environment.DATABASE_URL?.trim()
  if (urlValue) {
    let url: URL
    try {
      url = new URL(urlValue)
    } catch {
      throw new TypeError('DATABASE_URL must be a valid postgresql:// connection URL.')
    }
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.username || !url.pathname.slice(1)) {
      throw new TypeError('DATABASE_URL must include a postgresql:// host, username, and database name.')
    }
    const ssl = environment.DB_SSL === 'true' || url.searchParams.get('sslmode') === 'require' ||
      url.hostname.endsWith('.supabase.com') || url.hostname.endsWith('.supabase.co')
    const caPath = environment.DB_SSL_CA_PATH?.trim() || (ssl &&
      (url.hostname.endsWith('.supabase.com') || url.hostname.endsWith('.supabase.co'))
      ? path.resolve(process.cwd(), 'server', 'certs', 'supabase-prod-ca-2021.crt')
      : '')
    let sslCa: string | undefined
    if (caPath) {
      try {
        sslCa = readFileSync(path.resolve(process.cwd(), caPath), 'utf8')
      } catch {
        throw new TypeError('DB_SSL_CA_PATH must point to a readable Supabase Postgres root certificate.')
      }
    }
    return {
      connectionString: urlValue,
      host: url.hostname,
      port: url.port ? parseListenPort(url.port) : 5432,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      name: decodeURIComponent(url.pathname.slice(1)),
      ssl,
      ...(sslCa ? { sslCa } : {}),
      schema: environment.DB_SCHEMA?.trim() || 'mausam',
    }
  }

  const legacyMysqlFields = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']
  if (legacyMysqlFields.some((name) => Boolean(environment[name]?.trim()))) {
    throw new TypeError('Legacy Hostinger MySQL settings are no longer supported. Set DATABASE_URL to the Supabase PostgreSQL Session Pooler URL.')
  }
  return null
}

function parseSupabaseStorage(environment: Environment): SupabaseStorageConfig | null {
  const values = optionalGroup(environment, ['SUPABASE_URL', 'SUPABASE_SECRET_KEY'])
  const bucket = environment.SUPABASE_STORAGE_BUCKET?.trim() || 'mausam-media'
  if (!values) {
    if (environment.SUPABASE_STORAGE_BUCKET?.trim()) {
      throw new TypeError('Configure SUPABASE_URL and SUPABASE_SECRET_KEY together with the Storage bucket.')
    }
    return null
  }
  let url: URL
  try {
    url = new URL(values[0] ?? '')
  } catch {
    throw new TypeError('SUPABASE_URL must be a valid HTTPS Supabase project URL.')
  }
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) ||
    url.pathname !== '/' || url.search || url.hash) {
    throw new TypeError('SUPABASE_URL must be a valid HTTPS project origin (or local development URL).')
  }
  if (!/^[a-z0-9][a-z0-9._-]{1,62}$/i.test(bucket)) {
    throw new TypeError('SUPABASE_STORAGE_BUCKET must be 2-63 letters, numbers, dots, underscores, or hyphens.')
  }
  return { url: url.origin, secretKey: values[1] ?? '', bucket }
}

function validateOrigin(value: string, mode: AppMode): string {
  let origin: URL
  try {
    origin = new URL(value)
  } catch {
    throw new TypeError('PUBLIC_ORIGIN must be a valid http(s) origin.')
  }
  if ((origin.protocol !== 'https:' && origin.protocol !== 'http:') || origin.origin !== value.replace(/\/$/, '')) {
    throw new TypeError('PUBLIC_ORIGIN must contain only the origin, without a path, query, or fragment.')
  }
  if (mode === 'live' && origin.protocol !== 'https:') {
    throw new TypeError('PUBLIC_ORIGIN must use HTTPS in live mode.')
  }
  return origin.origin
}

export function loadConfig(environment: Environment = process.env): RuntimeConfig {
  const mode = parseAppMode(environment.APP_MODE)
  const trustProxyHops = parseTrustProxyHops(environment.TRUST_PROXY_HOPS)
  const database = parseDatabase(environment)
  const supabaseStorage = parseSupabaseStorage(environment)
  if (mode !== 'preview' && !database) {
    throw new TypeError(`Database credentials are required in ${mode} mode.`)
  }
  if (mode === 'live' && database && !supabaseStorage) {
    throw new TypeError('SUPABASE_URL and SUPABASE_SECRET_KEY are required in live mode for persistent media storage.')
  }

  const originValue = environment.PUBLIC_ORIGIN?.trim() || 'http://localhost:5173'
  const publicOrigin = validateOrigin(originValue, mode)
  const sessionSecret = environment.SESSION_SECRET?.trim() || null
  const jobRunnerSecret = environment.JOB_RUNNER_SECRET?.trim() || null
  const uploadsDirectory = environment.UPLOADS_DIR?.trim() || null
  const razorpayValues = optionalGroup(environment, ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'])
  const smtpValues = optionalGroup(environment, ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'])
  const bootstrapValues = optionalGroup(environment, ['ADMIN_BOOTSTRAP_EMAIL', 'ADMIN_BOOTSTRAP_PASSWORD'])
  const bootstrapEmail = bootstrapValues?.[0] ?? ''
  const bootstrapPassword = bootstrapValues?.[1] ?? ''

  if (mode !== 'preview') {
    const session = required(environment, 'SESSION_SECRET')
    if (Buffer.byteLength(session, 'utf8') < 32) throw new TypeError('SESSION_SECRET must contain at least 32 bytes.')
    const runnerSecret = required(environment, 'JOB_RUNNER_SECRET')
    if (Buffer.byteLength(runnerSecret, 'utf8') < 32) throw new TypeError('JOB_RUNNER_SECRET must contain at least 32 bytes.')
    if (!razorpayValues) throw new TypeError(`Razorpay credentials are required in ${mode} mode.`)
    const requiredKeyPrefix = mode === 'test' ? 'rzp_test_' : 'rzp_live_'
    if (!razorpayValues[0]?.startsWith(requiredKeyPrefix)) {
      throw new TypeError(`APP_MODE=${mode} requires a ${mode}-mode Razorpay key ID.`)
    }
  }

  if (bootstrapValues && bootstrapPassword.length < 16) {
    throw new TypeError('ADMIN_BOOTSTRAP_PASSWORD must contain at least 16 characters.')
  }
  if (database && uploadsDirectory && !path.isAbsolute(uploadsDirectory)) {
    throw new TypeError('UPLOADS_DIR must be an absolute path outside the deployed application directories.')
  }
  if (database && uploadsDirectory && /(?:^|[\\/])(?:hbuilds|public_html)(?:[\\/]|$)/i.test(uploadsDirectory)) {
    throw new TypeError('UPLOADS_DIR must not be inside hbuilds or public_html.')
  }
  if (database && !sessionSecret) throw new TypeError('SESSION_SECRET is required when a database is configured.')

  return {
    mode,
    port: parseListenPort(environment.PORT),
    trustProxyHops,
    publicOrigin,
    database,
    supabaseStorage,
    uploadsDir: uploadsDirectory,
    sessionSecret,
    jobRunnerSecret,
    adminBootstrap: bootstrapValues ? { email: bootstrapEmail.toLowerCase(), password: bootstrapPassword } : null,
    razorpay: razorpayValues
      ? { keyId: razorpayValues[0] ?? '', keySecret: razorpayValues[1] ?? '', webhookSecret: razorpayValues[2] ?? '' }
      : null,
    smtp: smtpValues
      ? {
          host: smtpValues[0] ?? '',
          port: parseListenPort(smtpValues[1] ?? ''),
          user: smtpValues[2] ?? '',
          password: smtpValues[3] ?? '',
          from: smtpValues[4] ?? '',
        }
      : null,
  }
}
