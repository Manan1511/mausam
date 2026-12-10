export type OrderFulfillmentFilter = 'all' | 'unfulfilled' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | 'exception'
export type OrderPaymentFilter = 'all' | 'pending' | 'failed' | 'paid' | 'partially_refunded' | 'refunded' | 'payment_exception' | 'paid_inventory_exception' | 'overpaid'
export type OrderRefundFilter = 'all' | 'none' | 'processing' | 'failed' | 'partially_refunded' | 'refunded' | 'exception'
export type AdminOrderSort = 'newest' | 'oldest' | 'total_high' | 'total_low'

export interface AdminOrderListFilters {
  search: string
  fulfillment: OrderFulfillmentFilter
  payment: OrderPaymentFilter
  refund: OrderRefundFilter
  sort: AdminOrderSort
}

export interface AdminOrderListQuery extends AdminOrderListFilters {
  after: string | null
  offset: number
}

export const ADMIN_ORDER_PAGE_SIZE = 50

const FULFILLMENT_STATUSES = new Set<OrderFulfillmentFilter>([
  'all', 'unfulfilled', 'processing', 'shipped', 'delivered', 'cancelled', 'exception',
])
const PAYMENT_STATUSES = new Set<OrderPaymentFilter>([
  'all', 'pending', 'failed', 'paid', 'partially_refunded', 'refunded', 'payment_exception',
  'paid_inventory_exception', 'overpaid',
])
const REFUND_STATUSES = new Set<OrderRefundFilter>([
  'all', 'none', 'processing', 'failed', 'partially_refunded', 'refunded', 'exception',
])
const SORT_ORDER: Record<AdminOrderSort, string> = {
  newest: 'created_at DESC, id DESC',
  oldest: 'created_at ASC, id ASC',
  total_high: 'total_paise DESC, created_at DESC, id DESC',
  total_low: 'total_paise ASC, created_at DESC, id DESC',
}

export class InvalidOrderListQueryError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidOrderListQueryError'
  }
}

function readString(input: Record<string, unknown>, key: string): string | undefined {
  const value = input[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new InvalidOrderListQueryError(`The ${key} order-list parameter is invalid.`)
  return value
}

function readStatus<T extends string>(
  input: Record<string, unknown>,
  key: string,
  allowed: ReadonlySet<T>,
  fallback: T,
): T {
  const value = readString(input, key)?.trim()
  if (!value) return fallback
  if (!allowed.has(value as T)) throw new InvalidOrderListQueryError(`The ${key} order-list filter is invalid.`)
  return value as T
}

function parseOffset(cursor: string | undefined): number {
  if (!cursor || cursor.length > 64) return 0
  try {
    const offset = Number(Buffer.from(cursor, 'base64url').toString('utf8'))
    return Number.isSafeInteger(offset) && offset >= 0 && offset < 1_000_000 ? offset : 0
  } catch {
    return 0
  }
}

export function parseAdminOrderListQuery(input: unknown): AdminOrderListQuery {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new InvalidOrderListQueryError('The order-list query is invalid.')
  }
  const params = input as Record<string, unknown>
  const search = (readString(params, 'search') ?? '').trim()
  if (search.length > 120) throw new InvalidOrderListQueryError('Search must be 120 characters or fewer.')

  const sortValue = readString(params, 'sort')?.trim() || 'newest'
  if (!Object.hasOwn(SORT_ORDER, sortValue)) throw new InvalidOrderListQueryError('The order-list sort is invalid.')

  const after = readString(params, 'after')
  return {
    after: after || null,
    offset: parseOffset(after),
    search,
    fulfillment: readStatus(params, 'fulfillment', FULFILLMENT_STATUSES, 'all'),
    payment: readStatus(params, 'payment', PAYMENT_STATUSES, 'all'),
    refund: readStatus(params, 'refund', REFUND_STATUSES, 'all'),
    sort: sortValue as AdminOrderSort,
  }
}

function escapeLike(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')
}

export function buildAdminOrderSelectQuery(query: AdminOrderListQuery): { sql: string; values: unknown[] } {
  const conditions: string[] = []
  const values: unknown[] = []

  if (query.search) {
    const searchPattern = `%${escapeLike(query.search.toLowerCase())}%`
    const searchConditions = [
      "LOWER(order_number) LIKE ? ESCAPE E'\\\\'",
      "LOWER(email) LIKE ? ESCAPE E'\\\\'",
    ]
    values.push(searchPattern, searchPattern)

    const phoneDigits = query.search.replace(/\D/g, '')
    if (phoneDigits) {
      searchConditions.push("regexp_replace(phone, '[^0-9]', '', 'g') LIKE ?")
      values.push(`%${phoneDigits}%`)
    }
    conditions.push(`(${searchConditions.join(' OR ')})`)
  }

  if (query.fulfillment !== 'all') {
    conditions.push('fulfillment_status = ?')
    values.push(query.fulfillment)
  }
  if (query.payment !== 'all') {
    conditions.push('payment_status = ?')
    values.push(query.payment)
  }
  if (query.refund !== 'all') {
    conditions.push('refund_status = ?')
    values.push(query.refund)
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const orderBy = SORT_ORDER[query.sort]
  return {
    sql: `SELECT id, order_number, email, phone, currency, subtotal_paise, shipping_paise, tax_paise,
       total_paise, payment_status, refund_status, fulfillment_status, address_snapshot, created_at,
       tracking_number, tracking_url, cancellation_reason FROM orders ${where}
     ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
    values: [...values, ADMIN_ORDER_PAGE_SIZE + 1, query.offset],
  }
}
