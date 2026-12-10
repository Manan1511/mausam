export interface RegistrationInput {
  email: string
  password: string
}

export function validatePassword(value: unknown): string {
  if (typeof value !== 'string' || value.length < 12 || Buffer.byteLength(value, 'utf8') > 1024) {
    throw new TypeError('Password must be at least 12 characters and no more than 1024 bytes.')
  }
  return value
}

function normalizeEmail(value: unknown): string {
  if (typeof value !== 'string') throw new TypeError('Enter a valid email address.')
  const email = value.trim().toLowerCase()
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) {
    throw new TypeError('Enter a valid email address.')
  }
  return email
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseRegistrationInput(value: unknown): RegistrationInput {
  if (!isRecord(value) || typeof value.email !== 'string' || typeof value.password !== 'string') {
    throw new TypeError('Provide a valid email address and password.')
  }
  return { email: normalizeEmail(value.email), password: validatePassword(value.password) }
}
