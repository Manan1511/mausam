import { createHash, randomBytes } from 'node:crypto'

export interface CreatedGuestOrderToken {
  token: string
  hash: string
}

export function createGuestOrderToken(): CreatedGuestOrderToken {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: createHash('sha256').update(token).digest('hex') }
}

export function hashGuestOrderToken(token: string): string | null {
  if (!/^[A-Za-z\d_-]{43}$/.test(token)) return null
  return createHash('sha256').update(token).digest('hex')
}
