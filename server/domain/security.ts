import {
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto'

const SCRYPT_N = 16_384
const SCRYPT_R = 8
const SCRYPT_P = 1
const SCRYPT_BYTES = 64
const SCRYPT_MAX_MEMORY = 64 * 1024 * 1024

function scrypt(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, SCRYPT_BYTES, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: SCRYPT_MAX_MEMORY,
    }, (error, key) => error ? reject(error) : resolve(key))
  })
}

export async function hashPassword(password: string): Promise<string> {
  if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 1024) {
    throw new TypeError('Password must be at least 12 characters and no more than 1024 bytes.')
  }
  const salt = randomBytes(16)
  const key = await scrypt(password, salt)
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64url')}$${key.toString('base64url')}`
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const parts = encoded.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt' || parts[1] !== String(SCRYPT_N) ||
    parts[2] !== String(SCRYPT_R) || parts[3] !== String(SCRYPT_P)) return false

  try {
    const saltPart = parts[4]
    const digestPart = parts[5]
    if (!saltPart || !digestPart) return false
    const salt = Buffer.from(saltPart, 'base64url')
    const expected = Buffer.from(digestPart, 'base64url')
    if (salt.length !== 16 || expected.length !== SCRYPT_BYTES) return false
    const actual = await scrypt(password, salt)
    return timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}

function assertHmacSecret(secret: string): void {
  if (Buffer.byteLength(secret, 'utf8') < 32) {
    throw new TypeError('Signing secret must contain at least 32 bytes.')
  }
}

export function createSignedToken<T extends Record<string, unknown>>(
  payload: T,
  secret: string,
  expiresAtMs: number,
): string {
  assertHmacSecret(secret)
  if (!Number.isSafeInteger(expiresAtMs) || expiresAtMs <= 0) {
    throw new TypeError('Token expiry must be a positive millisecond timestamp.')
  }
  const body = Buffer.from(JSON.stringify({ ...payload, exp: expiresAtMs })).toString('base64url')
  const signature = createHmac('sha256', secret).update(body).digest('base64url')
  return `${body}.${signature}`
}

export function verifySignedToken<T extends Record<string, unknown>>(
  token: string,
  secret: string,
  nowMs = Date.now(),
): (T & { exp: number }) | null {
  try {
    assertHmacSecret(secret)
    const [body, signature, extra] = token.split('.')
    if (!body || !signature || extra !== undefined) return null
    const expected = createHmac('sha256', secret).update(body).digest()
    const actual = Buffer.from(signature, 'base64url')
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null

    const payload: unknown = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload) ||
      !('exp' in payload) || typeof payload.exp !== 'number' ||
      !Number.isSafeInteger(payload.exp) || payload.exp <= nowMs) return null
    return payload as T & { exp: number }
  } catch {
    return null
  }
}

export function createCsrfToken(sessionToken: string, secret: string): string {
  if (!sessionToken) throw new TypeError('A session token is required to create a CSRF token.')
  assertHmacSecret(secret)
  return createHmac('sha256', secret).update(`csrf:${sessionToken}`).digest('base64url')
}

export function verifyCsrfToken(token: string, sessionToken: string, secret: string): boolean {
  try {
    const expected = Buffer.from(createCsrfToken(sessionToken, secret), 'base64url')
    const supplied = Buffer.from(token, 'base64url')
    return supplied.length === expected.length && timingSafeEqual(supplied, expected)
  } catch {
    return false
  }
}

function matchesHexSignature(message: Buffer | string, provided: string, secret: string): boolean {
  if (!/^[a-f\d]{64}$/i.test(provided)) return false
  const expected = createHmac('sha256', secret).update(message).digest()
  const actual = Buffer.from(provided, 'hex')
  return timingSafeEqual(actual, expected)
}

export function verifyRazorpayPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string,
): boolean {
  if (!orderId || !paymentId || !secret) return false
  return matchesHexSignature(`${orderId}|${paymentId}`, signature, secret)
}

export function verifyRazorpayWebhookSignature(
  rawBody: Buffer | string,
  signature: string,
  secret: string,
): boolean {
  if (!secret) return false
  return matchesHexSignature(rawBody, signature, secret)
}
