export interface RenderedEmail {
  subject: string
  text: string
  html: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function textValue(value: unknown, field: string, maximum = 500): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > maximum) {
    throw new TypeError(`The ${field} email value is invalid.`)
  }
  return value.trim()
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character)
}

function safeActionUrl(value: unknown): string {
  const raw = textValue(value, 'action URL', 2_000)
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new TypeError('The email action URL must be absolute.')
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
    throw new TypeError('The email action URL must use HTTP or HTTPS.')
  }
  return url.toString()
}

function message(subject: string, text: string, content: string): RenderedEmail {
  const safeSubject = subject.replace(/[\r\n<>]/g, '').slice(0, 180)
  return {
    subject: safeSubject,
    text,
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#f6f2eb;color:#27251f;font-family:Arial,sans-serif"><main style="max-width:600px;margin:32px auto;padding:32px;background:#fffdf9;border:1px solid #e9e1d4"><p style="letter-spacing:.18em;text-transform:uppercase;color:#a77f45;font-size:11px">Mausam Artwork</p>${content}<p style="color:#777;font-size:12px">Handcrafted with care in India.</p></main></body></html>`,
  }
}

export function renderOutboxEmail(templateKey: string, value: unknown): RenderedEmail {
  const payload = isRecord(value) ? value : {}
  switch (templateKey) {
    case 'verify-email':
    case 'password-reset': {
      const url = safeActionUrl(payload.actionUrl)
      const reset = templateKey === 'password-reset'
      const title = reset ? 'Reset your password' : 'Verify your email'
      const linkText = reset ? 'Choose a new password' : 'Verify email address'
      return message(
        `${reset ? 'Password reset' : 'Verify your email'} · Mausam Artwork`,
        `${title}\n\nOpen this secure link to continue: ${url}\n\nIf you did not request this, you can ignore this email.`,
        `<h1 style="font-family:Georgia,serif;font-weight:400">${title}</h1><p>Use the secure link below to continue.</p><p><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;background:#27251f;color:#fffdf9;text-decoration:none">${linkText}</a></p><p style="word-break:break-all;color:#777;font-size:12px">${escapeHtml(url)}</p><p>If you did not request this, you can ignore this email.</p>`,
      )
    }
    case 'order-confirmation': {
      const orderNumber = textValue(payload.orderNumber, 'order number', 40)
      const safeNumber = escapeHtml(orderNumber)
      const orderUrl = typeof payload.orderUrl === 'string'
        ? (() => { try { return safeActionUrl(payload.orderUrl) } catch { return null } })()
        : null
      const link = orderUrl ? `<p><a href="${escapeHtml(orderUrl)}">View your order status</a></p>` : ''
      const textLink = orderUrl ? `\n\nView your order status: ${orderUrl}` : ''
      return message(
        `Order confirmed · ${orderNumber}`,
        `Thank you for your order. Your order number is ${orderNumber}. We will email you when it ships.${textLink}`,
        `<h1 style="font-family:Georgia,serif;font-weight:400">Your order is confirmed</h1><p>Thank you for choosing Mausam Artwork.</p><p>Order number: <strong>${safeNumber}</strong></p><p>We will email you when your pieces are on their way.</p>${link}`,
      )
    }
    case 'shipment-confirmation': {
      const orderNumber = textValue(payload.orderNumber, 'order number', 40)
      const trackingNumber = payload.trackingNumber === null || payload.trackingNumber === undefined
        ? null
        : textValue(payload.trackingNumber, 'tracking number', 120)
      const trackingUrl = typeof payload.trackingUrl === 'string'
        ? (() => { try { return safeActionUrl(payload.trackingUrl) } catch { return null } })()
        : null
      return message(
        `Your order has shipped · ${orderNumber}`,
        `Order ${orderNumber} has shipped.${trackingNumber ? ` Tracking number: ${trackingNumber}` : ''}${trackingUrl ? `\nTrack your parcel: ${trackingUrl}` : ''}`,
        `<h1 style="font-family:Georgia,serif;font-weight:400">Your order is on its way</h1><p>Order number: <strong>${escapeHtml(orderNumber)}</strong></p>${trackingNumber ? `<p>Tracking number: ${escapeHtml(trackingNumber)}</p>` : ''}${trackingUrl ? `<p><a href="${escapeHtml(trackingUrl)}">Track your parcel</a></p>` : ''}`,
      )
    }
    case 'newsletter-confirmation': {
      const unsubscribeUrl = safeActionUrl(payload.unsubscribeUrl)
      return message(
        'Seasonal notes from Mausam Artwork',
        `You are subscribed to seasonal notes from Mausam Artwork.\n\nTo unsubscribe, open: ${unsubscribeUrl}`,
        `<h1 style="font-family:Georgia,serif;font-weight:400">A little note from our atelier</h1><p>You are subscribed to seasonal releases and stories from Mausam Artwork.</p><p><a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe from these emails</a></p>`,
      )
    }
    case 'newsletter-unsubscribed':
      return message(
        'You have been unsubscribed · Mausam Artwork',
        'You have been unsubscribed from seasonal notes from Mausam Artwork.',
        '<h1 style="font-family:Georgia,serif;font-weight:400">You have been unsubscribed</h1><p>You will no longer receive seasonal notes from Mausam Artwork.</p>',
      )
    default:
      throw new TypeError('The email template is not supported.')
  }
}
