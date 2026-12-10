import {
  createHash,
  randomBytes,
  randomUUID,
} from 'node:crypto'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'
import { hashPassword, verifyPassword } from '../domain/security.js'
import { clearPersistentRateLimit, consumePersistentRateLimit } from './rateLimitStore.js'
import type { RateLimitPolicy } from './rateLimit.js'
import { consumeRegistrationLimits } from './registrationRateLimit.js'
import { parseRegistrationInput, validatePassword } from './validation.js'

export type AuthRole = 'customer' | 'admin'

export interface AuthUser {
  id: string
  email: string
  role: AuthRole
  emailVerified: boolean
}

export interface SessionRecord {
  id: string
  user: AuthUser | null
  expiresAt: Date
}

export interface CreatedSession {
  id: string
  token: string
  expiresAt: Date
}

interface UserRow extends RowDataPacket {
  id: string
  email: string
  password_hash: string
  role: AuthRole
  email_verified_at: Date | string | null
  disabled_at: Date | string | null
}

interface SessionRow extends RowDataPacket {
  session_id: string
  user_id: string | null
  expires_at: Date | string
  email: string | null
  role: AuthRole | null
  email_verified_at: Date | string | null
  disabled_at: Date | string | null
}

interface OneTimeTokenRow extends RowDataPacket {
  id: string
  user_id: string
  email: string
}

export class AuthServiceError extends Error {
  constructor(readonly code: 'invalid_credentials' | 'rate_limited' | 'email_unverified', readonly status: number) {
    super(code)
    this.name = 'AuthServiceError'
  }
}

const LOGIN_POLICY: RateLimitPolicy = { maxAttempts: 8, windowMs: 15 * 60_000, blockMs: 15 * 60_000 }
const RECOVERY_POLICY: RateLimitPolicy = { maxAttempts: 3, windowMs: 60 * 60_000, blockMs: 60 * 60_000 }
const DUMMY_PASSWORD_HASH = hashPassword('Mausam Dummy Password Never Used 2026!')
const SESSION_LIFETIME_MS = 14 * 24 * 60 * 60_000
const ADMIN_SESSION_LIFETIME_MS = 8 * 60 * 60_000

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value)
}

async function transaction<T>(pool: Pool, action: (connection: PoolConnection) => Promise<T>): Promise<T> {
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const result = await action(connection)
    await connection.commit()
    return result
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

function serviceEmail(value: unknown): string {
  return parseRegistrationInput({ email: value, password: 'PlaceholderPassword1!' }).email
}

async function createOneTimeToken(
  connection: PoolConnection,
  userId: string,
  email: string,
  purpose: 'email-verification' | 'password-reset',
  origin: string,
): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = sha256(token)
  const id = randomUUID()
  const expiryMs = purpose === 'email-verification' ? 24 * 60 * 60_000 : 60 * 60_000
  const expiresAt = new Date(Date.now() + expiryMs)
  await connection.execute(
    'INSERT INTO user_tokens (id, user_id, token_hash, purpose, expires_at) VALUES (?, ?, ?, ?, ?)',
    [id, userId, tokenHash, purpose, expiresAt],
  )
  const templateKey = purpose === 'email-verification' ? 'verify-email' : 'password-reset'
  const path = purpose === 'email-verification' ? '/verify-email' : '/reset-password'
  const actionUrl = `${origin}${path}?token=${encodeURIComponent(token)}`
  await connection.execute(
    `INSERT INTO email_outbox (id, notification_key, recipient, template_key, payload_json)
     VALUES (?, ?, ?, ?, ?) ON CONFLICT (notification_key) DO NOTHING`,
    [randomUUID(), `${purpose}:${userId}:${tokenHash}`, email, templateKey, JSON.stringify({ actionUrl })],
  )
  return token
}

export async function createCustomerAccount(
  pool: Pool,
  input: unknown,
  publicOrigin: string,
  sessionSecret: string,
  clientAddress: string,
): Promise<{ userId: string; verificationToken: string } | null> {
  const credentials = parseRegistrationInput(input)
  if (!await consumeRegistrationLimits(
    (bucket, policy) => consumePersistentRateLimit(pool, bucket, sessionSecret, policy),
    credentials.email,
    clientAddress,
  )) {
    throw new AuthServiceError('rate_limited', 429)
  }
  const passwordHash = await hashPassword(credentials.password)
  const userId = randomUUID()
  try {
    return await transaction(pool, async (connection) => {
      await connection.execute(
        `INSERT INTO users (id, email, password_hash, role)
         VALUES (?, ?, ?, 'customer')`,
        [userId, credentials.email, passwordHash],
      )
      const verificationToken = await createOneTimeToken(
        connection,
        userId,
        credentials.email,
        'email-verification',
        publicOrigin,
      )
      return { userId, verificationToken }
    })
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') return null
    throw error
  }
}

export async function verifyEmailToken(pool: Pool, token: string): Promise<boolean> {
  if (!/^[A-Za-z\d_-]{32,100}$/.test(token)) return false
  return transaction(pool, async (connection) => {
    const [rows] = await connection.execute<OneTimeTokenRow[]>(
      `SELECT t.id, t.user_id, u.email
       FROM user_tokens t JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = ? AND t.purpose = 'email-verification'
         AND t.used_at IS NULL AND t.expires_at > CURRENT_TIMESTAMP(3)
       LIMIT 1 FOR UPDATE`,
      [sha256(token)],
    )
    const record = rows[0]
    if (!record) return false
    await connection.execute('UPDATE users SET email_verified_at = CURRENT_TIMESTAMP(3) WHERE id = ?', [record.user_id])
    await connection.execute('UPDATE user_tokens SET used_at = CURRENT_TIMESTAMP(3) WHERE id = ?', [record.id])
    return true
  })
}

export async function createSession(
  pool: Pool,
  userId: string | null,
  role: AuthRole | null = 'customer',
): Promise<CreatedSession> {
  const id = randomUUID()
  const token = randomBytes(32).toString('base64url')
  const lifetime = role === 'admin' ? ADMIN_SESSION_LIFETIME_MS : SESSION_LIFETIME_MS
  const expiresAt = new Date(Date.now() + lifetime)
  await pool.execute(
    'INSERT INTO sessions (id, token_hash, user_id, expires_at) VALUES (?, ?, ?, ?)',
    [id, sha256(token), userId, expiresAt],
  )
  return { id, token, expiresAt }
}

export async function rotateSessionToAnonymous(
  pool: Pool,
  oldSessionId: string,
  oldToken: string,
): Promise<CreatedSession | null> {
  return transaction(pool, async (connection) => {
    const tokenHash = sha256(oldToken)
    const [rows] = await connection.execute<Array<RowDataPacket & { id: string }>>(
      `SELECT id FROM sessions WHERE id = ? AND token_hash = ? AND expires_at > CURRENT_TIMESTAMP(3) FOR UPDATE`,
      [oldSessionId, tokenHash],
    )
    if (!rows[0]) return null

    const id = randomUUID()
    const token = randomBytes(32).toString('base64url')
    const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS)
    await connection.execute(
      'INSERT INTO sessions (id, token_hash, user_id, expires_at) VALUES (?, ?, NULL, ?)',
      [id, sha256(token), expiresAt],
    )
    await connection.execute(
      `UPDATE carts SET session_id = ?, user_id = NULL WHERE session_id = ? AND status = 'active'`,
      [id, oldSessionId],
    )
    await connection.execute('DELETE FROM sessions WHERE id = ? AND token_hash = ?', [oldSessionId, tokenHash])
    return { id, token, expiresAt }
  })
}

export async function getSessionByToken(pool: Pool, token: string): Promise<SessionRecord | null> {
  if (!/^[A-Za-z\d_-]{32,100}$/.test(token)) return null
  const [rows] = await pool.execute<SessionRow[]>(
    `SELECT s.id AS session_id, s.user_id, s.expires_at, u.email, u.role, u.email_verified_at, u.disabled_at
     FROM sessions s LEFT JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > CURRENT_TIMESTAMP(3)
     LIMIT 1`,
    [sha256(token)],
  )
  const row = rows[0]
  if (!row || (row.user_id !== null && (!row.email || row.disabled_at))) return null
  const user: AuthUser | null = row.user_id && row.email && row.role
    ? {
        id: row.user_id,
        email: row.email,
        role: row.role,
        emailVerified: row.email_verified_at !== null,
      }
    : null
  return { id: row.session_id, user, expiresAt: asDate(row.expires_at) }
}

export async function pruneExpiredAuthData(pool: Pool): Promise<number> {
  const [sessions] = await pool.execute(
    `DELETE FROM sessions WHERE id IN (
       SELECT id FROM sessions WHERE expires_at <= CURRENT_TIMESTAMP(3) ORDER BY expires_at LIMIT 500
     )`,
  )
  const [rateLimits] = await pool.execute(
    `DELETE FROM auth_rate_limits WHERE key_hash IN (
       SELECT key_hash FROM auth_rate_limits WHERE window_started_at < CURRENT_TIMESTAMP(3) - INTERVAL '1 day' LIMIT 500
     )`,
  )
  return ('affectedRows' in sessions ? Number(sessions.affectedRows) : 0) +
    ('affectedRows' in rateLimits ? Number(rateLimits.affectedRows) : 0)
}

export async function deleteSessionByToken(pool: Pool, token: string): Promise<void> {
  if (!token) return
  await pool.execute('DELETE FROM sessions WHERE token_hash = ?', [sha256(token)])
}

export async function revokeAllSessions(pool: Pool, userId: string): Promise<void> {
  await pool.execute('DELETE FROM sessions WHERE user_id = ?', [userId])
}

export async function authenticatePassword(
  pool: Pool,
  input: unknown,
  role: AuthRole,
  sessionSecret: string,
): Promise<AuthUser> {
  if (typeof input !== 'object' || input === null || Array.isArray(input) ||
    !('email' in input) || !('password' in input) || typeof input.password !== 'string') {
    throw new TypeError('Provide an email address and password.')
  }
  const email = serviceEmail(input.email)
  const password = input.password
  if (Buffer.byteLength(password, 'utf8') > 1024) throw new TypeError('Password is too long.')
  const bucket = `login:${role}:${email}`
  if (!await consumePersistentRateLimit(pool, bucket, sessionSecret, LOGIN_POLICY)) {
    throw new AuthServiceError('rate_limited', 429)
  }

  const [rows] = await pool.execute<UserRow[]>(
    'SELECT id, email, password_hash, role, email_verified_at, disabled_at FROM users WHERE email = ? LIMIT 1',
    [email],
  )
  const user = rows[0]
  const passwordMatches = await verifyPassword(password, user?.password_hash ?? await DUMMY_PASSWORD_HASH)
  if (!user || !passwordMatches || user.disabled_at || user.role !== role) {
    throw new AuthServiceError('invalid_credentials', 401)
  }
  if (role === 'customer' && !user.email_verified_at) {
    await clearPersistentRateLimit(pool, bucket, sessionSecret)
    throw new AuthServiceError('email_unverified', 403)
  }

  await clearPersistentRateLimit(pool, bucket, sessionSecret)
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    emailVerified: user.email_verified_at !== null,
  }
}

export async function issuePasswordResetToken(
  pool: Pool,
  rawEmail: unknown,
  publicOrigin: string,
  sessionSecret: string,
): Promise<{ token: string; userId: string } | null> {
  const email = serviceEmail(rawEmail)
  if (!await consumePersistentRateLimit(pool, `password-reset:${email}`, sessionSecret, RECOVERY_POLICY)) return null
  const [rows] = await pool.execute<UserRow[]>(
    'SELECT id, email, password_hash, role, email_verified_at, disabled_at FROM users WHERE email = ? AND disabled_at IS NULL LIMIT 1',
    [email],
  )
  const user = rows[0]
  if (!user) return null
  return transaction(pool, async (connection) => {
    await connection.execute(
      "UPDATE user_tokens SET used_at = CURRENT_TIMESTAMP(3) WHERE user_id = ? AND purpose = 'password-reset' AND used_at IS NULL",
      [user.id],
    )
    const token = await createOneTimeToken(connection, user.id, user.email, 'password-reset', publicOrigin)
    return { token, userId: user.id }
  })
}

export async function resetPassword(pool: Pool, token: string, nextPassword: unknown): Promise<boolean> {
  const password = validatePassword(nextPassword)
  if (!/^[A-Za-z\d_-]{32,100}$/.test(token)) return false
  const passwordHash = await hashPassword(password)
  return transaction(pool, async (connection) => {
    const [rows] = await connection.execute<OneTimeTokenRow[]>(
      `SELECT t.id, t.user_id, u.email
       FROM user_tokens t JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = ? AND t.purpose = 'password-reset'
         AND t.used_at IS NULL AND t.expires_at > CURRENT_TIMESTAMP(3) AND u.disabled_at IS NULL
       LIMIT 1 FOR UPDATE`,
      [sha256(token)],
    )
    const record = rows[0]
    if (!record) return false
    await connection.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, record.user_id])
    await connection.execute('UPDATE user_tokens SET used_at = CURRENT_TIMESTAMP(3) WHERE id = ?', [record.id])
    await connection.execute('DELETE FROM sessions WHERE user_id = ?', [record.user_id])
    await connection.execute(
      `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
       VALUES (?, ?, 'password_reset', 'user', ?, NULL)`,
      [randomUUID(), record.user_id, record.user_id],
    )
    return true
  })
}

export async function bootstrapInitialAdmin(
  pool: Pool,
  credentials: { email: string; password: string } | null,
): Promise<boolean> {
  if (!credentials) return false
  const input = parseRegistrationInput(credentials)
  const passwordHash = await hashPassword(input.password)
  const connection = await pool.getConnection()
  let lockHeld = false
  try {
    await connection.execute('SELECT pg_advisory_lock(1196576845, 2)')
    lockHeld = true
    await connection.beginTransaction()
    const [markerRows] = await connection.execute<RowDataPacket[]>(
      'SELECT setting_key FROM site_settings WHERE setting_key = ? FOR UPDATE',
      ['admin_bootstrap_consumed'],
    )
    if (markerRows.length > 0) {
      await connection.commit()
      return false
    }

    const [existingAdmins] = await connection.execute<RowDataPacket[]>(
      "SELECT id FROM users WHERE role = 'admin' LIMIT 1 FOR UPDATE",
    )
    if (existingAdmins.length > 0) {
      await connection.execute(
        'INSERT INTO site_settings (setting_key, value_json, revision) VALUES (?, ?, 1) ON CONFLICT (setting_key) DO NOTHING',
        ['admin_bootstrap_consumed', JSON.stringify({ completed: true, created: false })],
      )
      await connection.commit()
      return false
    }

    const userId = randomUUID()
    await connection.execute(
      `INSERT INTO users (id, email, password_hash, role, email_verified_at)
       VALUES (?, ?, ?, 'admin', CURRENT_TIMESTAMP(3))`,
      [userId, input.email, passwordHash],
    )
    await connection.execute(
      'INSERT INTO site_settings (setting_key, value_json, revision) VALUES (?, ?, 1)',
      ['admin_bootstrap_consumed', JSON.stringify({ completed: true, created: true })],
    )
    await connection.execute(
      `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
       VALUES (?, ?, 'admin_bootstrap', 'user', ?, NULL)`,
      [randomUUID(), userId, userId],
    )
    await connection.commit()
    return true
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    try {
      if (lockHeld) await connection.query('SELECT pg_advisory_unlock(1196576845, 2)')
    } finally {
      connection.release()
    }
  }
}

export async function createAdminUser(pool: Pool, credentials: unknown): Promise<string> {
  const input = parseRegistrationInput(credentials)
  const passwordHash = await hashPassword(input.password)
  const userId = randomUUID()
  await transaction(pool, async (connection) => {
    await connection.execute(
      `INSERT INTO users (id, email, password_hash, role, email_verified_at)
       VALUES (?, ?, ?, 'admin', CURRENT_TIMESTAMP(3))`,
      [userId, input.email, passwordHash],
    )
    await connection.execute(
      `INSERT INTO audit_log (id, actor_user_id, action, target_type, target_id, change_json)
       VALUES (?, NULL, 'admin_created', 'user', ?, NULL)`,
      [randomUUID(), userId],
    )
  })
  return userId
}

export async function issueEmailVerificationToken(
  pool: Pool,
  userId: string,
  publicOrigin: string,
): Promise<string | null> {
  const [rows] = await pool.execute<UserRow[]>(
    'SELECT id, email, password_hash, role, email_verified_at, disabled_at FROM users WHERE id = ? AND disabled_at IS NULL LIMIT 1',
    [userId],
  )
  const user = rows[0]
  if (!user || user.email_verified_at) return null
  return transaction(pool, async (connection) => {
    await connection.execute(
      "UPDATE user_tokens SET used_at = CURRENT_TIMESTAMP(3) WHERE user_id = ? AND purpose = 'email-verification' AND used_at IS NULL",
      [userId],
    )
    return createOneTimeToken(connection, userId, user.email, 'email-verification', publicOrigin)
  })
}

export async function issueVerificationForEmail(
  pool: Pool,
  rawEmail: unknown,
  publicOrigin: string,
  sessionSecret: string,
): Promise<'rate_limited' | 'sent' | 'not_needed'> {
  const email = serviceEmail(rawEmail)
  if (!await consumePersistentRateLimit(pool, `verification:${email}`, sessionSecret, RECOVERY_POLICY)) return 'rate_limited'
  const [rows] = await pool.execute<UserRow[]>(
    "SELECT id, email, password_hash, role, email_verified_at, disabled_at FROM users WHERE email = ? AND role = 'customer' AND disabled_at IS NULL LIMIT 1",
    [email],
  )
  const user = rows[0]
  if (!user || user.email_verified_at) return 'not_needed'
  await transaction(pool, async (connection) => {
    await connection.execute(
      "UPDATE user_tokens SET used_at = CURRENT_TIMESTAMP(3) WHERE user_id = ? AND purpose = 'email-verification' AND used_at IS NULL",
      [user.id],
    )
    await createOneTimeToken(connection, user.id, user.email, 'email-verification', publicOrigin)
  })
  return 'sent'
}
