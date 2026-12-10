import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { Pool, PoolConnection, RowDataPacket } from '../db/pool.js'

interface SubscriptionRow extends RowDataPacket {
  id: string
  status: 'subscribed' | 'unsubscribed'
  unsubscribe_token_hash: string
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

export function normalizeNewsletterEmail(value: unknown): string {
  if (typeof value !== 'string') throw new TypeError('Enter a valid email address.')
  const email = value.trim().toLowerCase()
  const hasControlCharacters = Array.from(email).some((character) => {
    const code = character.codePointAt(0) ?? 0
    return code <= 31 || code === 127
  })
  if (email.length > 320 || hasControlCharacters || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new TypeError('Enter a valid email address.')
  }
  return email
}

export function createNewsletterToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashNewsletterToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export async function subscribeNewsletter(pool: Pool, publicOrigin: string, rawEmail: unknown): Promise<void> {
  const email = normalizeNewsletterEmail(rawEmail)
  const token = createNewsletterToken()
  const tokenHash = hashNewsletterToken(token)
  const unsubscribeUrl = `${publicOrigin}/newsletter/unsubscribe?token=${encodeURIComponent(token)}`

  await transaction(pool, async (connection) => {
    await connection.execute(
      `INSERT INTO newsletter_subscriptions (id, email, unsubscribe_token_hash, status)
       VALUES (?, ?, ?, 'subscribed') ON CONFLICT (email) DO NOTHING`,
      [randomUUID(), email, tokenHash],
    )
    const [rows] = await connection.execute<SubscriptionRow[]>(
      'SELECT id, status, unsubscribe_token_hash FROM newsletter_subscriptions WHERE email = ? FOR UPDATE',
      [email],
    )
    const subscription = rows[0]
    if (!subscription) throw new Error('newsletter_subscription_unavailable')
    if (subscription.status === 'unsubscribed') {
      await connection.execute(
        `UPDATE newsletter_subscriptions SET status = 'subscribed', unsubscribe_token_hash = ?,
           subscribed_at = CURRENT_TIMESTAMP(3), unsubscribed_at = NULL WHERE id = ?`,
        [tokenHash, subscription.id],
      )
    } else if (subscription.unsubscribe_token_hash !== tokenHash) {
      return
    }
    await connection.execute(
      `INSERT INTO email_outbox (id, notification_key, recipient, template_key, payload_json)
       VALUES (?, ?, ?, 'newsletter-confirmation', ?) ON CONFLICT (notification_key) DO NOTHING`,
      [randomUUID(), `newsletter-subscription:${subscription.id}:${tokenHash}`, email, JSON.stringify({ unsubscribeUrl })],
    )
  })
}

export async function unsubscribeNewsletter(pool: Pool, rawToken: unknown): Promise<boolean> {
  if (typeof rawToken !== 'string' || !/^[A-Za-z\d_-]{40,100}$/.test(rawToken)) return false
  const tokenHash = hashNewsletterToken(rawToken)
  return transaction(pool, async (connection) => {
    const [rows] = await connection.execute<SubscriptionRow[]>(
      `SELECT id, status, unsubscribe_token_hash FROM newsletter_subscriptions
       WHERE unsubscribe_token_hash = ? AND status = 'subscribed' LIMIT 1 FOR UPDATE`,
      [tokenHash],
    )
    const subscription = rows[0]
    if (!subscription) return false
    await connection.execute(
      `UPDATE newsletter_subscriptions SET status = 'unsubscribed', unsubscribed_at = CURRENT_TIMESTAMP(3)
       WHERE id = ? AND status = 'subscribed'`,
      [subscription.id],
    )
    await connection.execute(
      `INSERT INTO email_outbox (id, notification_key, recipient, template_key, payload_json)
       SELECT ?, ?, email, 'newsletter-unsubscribed', '{}' FROM newsletter_subscriptions WHERE id = ?
       ON CONFLICT (notification_key) DO NOTHING`,
      [randomUUID(), `newsletter-unsubscribed:${subscription.id}:${tokenHash}`, subscription.id],
    )
    return true
  })
}
