import type { RateLimitPolicy } from './rateLimit.js'

export type RegistrationRateLimitConsumer = (bucket: string, policy: RateLimitPolicy) => Promise<boolean>

export const REGISTRATION_EMAIL_POLICY: RateLimitPolicy = {
  maxAttempts: 5,
  windowMs: 60 * 60_000,
  blockMs: 60 * 60_000,
}

export const REGISTRATION_NETWORK_POLICY: RateLimitPolicy = {
  maxAttempts: 10,
  windowMs: 60 * 60_000,
  blockMs: 60 * 60_000,
}

export async function consumeRegistrationLimits(
  consume: RegistrationRateLimitConsumer,
  email: string,
  clientAddress: string,
): Promise<boolean> {
  if (!clientAddress || clientAddress.length > 100) throw new TypeError('A valid client address is required for registration.')
  const networkAllowed = await consume(`registration-network:${clientAddress}`, REGISTRATION_NETWORK_POLICY)
  if (!networkAllowed) return false
  return consume(`registration-email:${email}`, REGISTRATION_EMAIL_POLICY)
}
