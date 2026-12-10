export interface RazorpayOrder {
  id: string
  amount: number
  amountPaid: number
  currency: string
  receipt: string
  status: string
  notes?: Record<string, unknown>
}

export interface RazorpayPayment {
  id: string
  order_id: string
  amount: number
  currency: string
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed'
  captured: boolean
  method?: string
}

export interface RazorpayRefund {
  id: string
  payment_id: string
  amount: number
  currency: string
  status: 'created' | 'pending' | 'processed' | 'failed'
}

export class RazorpayRequestError extends Error {
  constructor(message: string, readonly status: number, readonly uncertain: boolean) {
    super(message)
    this.name = 'RazorpayRequestError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseOrder(value: unknown): RazorpayOrder | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id ||
    typeof value.amount !== 'number' || !Number.isSafeInteger(value.amount) ||
    typeof value.currency !== 'string' || typeof value.receipt !== 'string' ||
    typeof value.status !== 'string' ||
    (value.amount_paid !== undefined && (typeof value.amount_paid !== 'number' || !Number.isSafeInteger(value.amount_paid)))) return null
  return {
    id: value.id,
    amount: value.amount,
    amountPaid: typeof value.amount_paid === 'number' ? value.amount_paid : 0,
    currency: value.currency,
    receipt: value.receipt,
    status: value.status,
    ...(isRecord(value.notes) ? { notes: value.notes } : {}),
  }
}

function parsePayment(value: unknown): RazorpayPayment | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.order_id !== 'string' ||
    typeof value.amount !== 'number' || !Number.isSafeInteger(value.amount) || typeof value.currency !== 'string' ||
    typeof value.status !== 'string' || !['created', 'authorized', 'captured', 'refunded', 'failed'].includes(value.status)) return null
  return {
    id: value.id,
    order_id: value.order_id,
    amount: value.amount,
    currency: value.currency,
    status: value.status as RazorpayPayment['status'],
    captured: value.captured === true || value.status === 'captured',
    ...(typeof value.method === 'string' ? { method: value.method } : {}),
  }
}

function parseRefund(value: unknown): RazorpayRefund | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.payment_id !== 'string' ||
    typeof value.amount !== 'number' || !Number.isSafeInteger(value.amount) || typeof value.currency !== 'string' ||
    typeof value.status !== 'string' || !['created', 'pending', 'processed', 'failed'].includes(value.status)) return null
  return {
    id: value.id,
    payment_id: value.payment_id,
    amount: value.amount,
    currency: value.currency,
    status: value.status as RazorpayRefund['status'],
  }
}

export class RazorpayClient {
  private readonly authorization: string

  constructor(
    readonly keyId: string,
    keySecret: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {
    this.authorization = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`
  }

  private async request(path: string, init: RequestInit = {}): Promise<unknown> {
    let response: Response
    try {
      response = await this.fetcher(`https://api.razorpay.com/v1${path}`, {
        ...init,
        headers: {
          authorization: this.authorization,
          accept: 'application/json',
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...init.headers,
        },
        signal: init.signal ?? AbortSignal.timeout(15_000),
      })
    } catch {
      throw new RazorpayRequestError('Razorpay could not be reached.', 0, true)
    }

    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      throw new RazorpayRequestError('Razorpay returned an unreadable response.', response.status, response.status >= 500)
    }
    if (!response.ok) {
      throw new RazorpayRequestError('Razorpay rejected the request.', response.status, response.status >= 500)
    }
    return payload
  }

  async findOrderByReceipt(receipt: string): Promise<RazorpayOrder | null> {
    const query = new URLSearchParams({ receipt })
    const payload = await this.request(`/orders?${query.toString()}`)
    if (!isRecord(payload) || !Array.isArray(payload.items)) return null
    for (const item of payload.items) {
      const order = parseOrder(item)
      if (order?.receipt === receipt) return order
    }
    return null
  }

  async fetchOrder(orderId: string): Promise<RazorpayOrder> {
    if (!/^[A-Za-z\d_-]{1,64}$/.test(orderId)) throw new TypeError('The Razorpay order ID is invalid.')
    const payload = await this.request(`/orders/${encodeURIComponent(orderId)}`)
    const order = parseOrder(payload)
    if (!order) throw new RazorpayRequestError('Razorpay returned an invalid order record.', 502, true)
    return order
  }

  async createOrder(input: { amountPaise: number; receipt: string; notes: Record<string, string> }): Promise<RazorpayOrder> {
    if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise < 100 || input.amountPaise > 100_000_000_000 ||
      !/^[A-Za-z\d_-]{1,40}$/.test(input.receipt)) {
      throw new TypeError('The Razorpay order details are invalid.')
    }
    try {
      const payload = await this.request('/orders', {
        method: 'POST',
        body: JSON.stringify({
          amount: input.amountPaise,
          currency: 'INR',
          receipt: input.receipt,
          notes: input.notes,
        }),
      })
      const order = parseOrder(payload)
      if (!order || order.amount !== input.amountPaise || order.currency !== 'INR' || order.receipt !== input.receipt) {
        throw new RazorpayRequestError('Razorpay returned mismatched order details.', 502, true)
      }
      return order
    } catch (error) {
      if (error instanceof TypeError) throw error
      const initialError = error instanceof RazorpayRequestError
        ? error
        : new RazorpayRequestError('Razorpay order creation could not be confirmed.', 0, true)
      try {
        const recovered = await this.findOrderByReceipt(input.receipt)
        if (recovered && recovered.amount === input.amountPaise && recovered.currency === 'INR') return recovered
      } catch {
        // Preserve the first result: the remote create may still have succeeded.
      }
      throw initialError
    }
  }

  async fetchPayment(paymentId: string): Promise<RazorpayPayment> {
    if (!/^[A-Za-z\d_-]{1,64}$/.test(paymentId)) throw new TypeError('The Razorpay payment ID is invalid.')
    const payload = await this.request(`/payments/${encodeURIComponent(paymentId)}`)
    const payment = parsePayment(payload)
    if (!payment) throw new RazorpayRequestError('Razorpay returned an invalid payment record.', 502, true)
    return payment
  }

  async fetchOrderPayments(orderId: string): Promise<RazorpayPayment[]> {
    if (!/^[A-Za-z\d_-]{1,64}$/.test(orderId)) throw new TypeError('The Razorpay order ID is invalid.')
    const payload = await this.request(`/orders/${encodeURIComponent(orderId)}/payments`)
    if (!isRecord(payload) || !Array.isArray(payload.items)) {
      throw new RazorpayRequestError('Razorpay returned an invalid order payment collection.', 502, true)
    }
    const payments: RazorpayPayment[] = []
    for (const value of payload.items) {
      const payment = parsePayment(value)
      if (!payment || payment.order_id !== orderId) {
        throw new RazorpayRequestError('Razorpay returned a payment for a different order.', 502, true)
      }
      payments.push(payment)
    }
    return payments
  }

  async fetchRefund(refundId: string): Promise<RazorpayRefund> {
    if (!/^[A-Za-z\d_-]{1,64}$/.test(refundId)) throw new TypeError('The Razorpay refund ID is invalid.')
    const payload = await this.request(`/refunds/${encodeURIComponent(refundId)}`)
    const refund = parseRefund(payload)
    if (!refund) throw new RazorpayRequestError('Razorpay returned an invalid refund record.', 502, true)
    return refund
  }
}
