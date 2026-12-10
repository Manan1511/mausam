import assert from 'node:assert/strict'
import { test } from 'node:test'

interface ParsedOrderQuery {
  after: string | null
  search: string
  fulfillment: string
  payment: string
  refund: string
  sort: string
  offset: number
}

interface OrderQueryModule {
  parseAdminOrderListQuery(input: unknown): ParsedOrderQuery
  buildAdminOrderSelectQuery(query: ParsedOrderQuery): { sql: string; values: unknown[] }
  InvalidOrderListQueryError: new (...args: never[]) => Error
}

const orderQueryPath: string = '../server/admin/orderQuery.ts'
const loadedOrderQuery = await import(orderQueryPath).catch(() => null)

function orderQuery(): OrderQueryModule {
  assert.ok(loadedOrderQuery, 'server/admin/orderQuery.ts exports the order query helpers')
  return loadedOrderQuery as OrderQueryModule
}

test('order query defaults to newest and preserves the first 50-row page', () => {
  const { parseAdminOrderListQuery, buildAdminOrderSelectQuery } = orderQuery()
  const query = parseAdminOrderListQuery({})
  const built = buildAdminOrderSelectQuery(query)

  assert.equal(query.sort, 'newest')
  assert.equal(query.offset, 0)
  assert.match(built.sql, /ORDER BY created_at DESC, id DESC LIMIT \? OFFSET \?$/)
  assert.deepEqual(built.values, [51, 0])
})

test('order sort modes have deterministic tie-breakers', () => {
  const { parseAdminOrderListQuery, buildAdminOrderSelectQuery } = orderQuery()
  const expected = new Map([
    ['newest', 'ORDER BY created_at DESC, id DESC'],
    ['oldest', 'ORDER BY created_at ASC, id ASC'],
    ['total_high', 'ORDER BY total_paise DESC, created_at DESC, id DESC'],
    ['total_low', 'ORDER BY total_paise ASC, created_at DESC, id DESC'],
  ])

  for (const [sort, orderBy] of expected) {
    const built = buildAdminOrderSelectQuery(parseAdminOrderListQuery({ sort }))
    assert.ok(built.sql.endsWith(`${orderBy} LIMIT ? OFFSET ?`), `${sort} uses ${orderBy}`)
  }
})

test('search trims and lowercases order/email terms and matches phone digits', () => {
  const { parseAdminOrderListQuery, buildAdminOrderSelectQuery } = orderQuery()
  const query = parseAdminOrderListQuery({ search: '  MA-123@ExAmPle.com  ' })
  const built = buildAdminOrderSelectQuery(query)

  assert.equal(query.search, 'MA-123@ExAmPle.com')
  assert.match(built.sql, /LOWER\(order_number\) LIKE \?/)
  assert.match(built.sql, /LOWER\(email\) LIKE \?/)
  assert.match(built.sql, /regexp_replace\(phone, '\[\^0-9\]', '', 'g'\) LIKE \?/)
  assert.deepEqual(built.values, ['%ma-123@example.com%', '%ma-123@example.com%', '%123%', 51, 0])
})

test('search treats LIKE wildcard characters as literal text', () => {
  const { parseAdminOrderListQuery, buildAdminOrderSelectQuery } = orderQuery()
  const built = buildAdminOrderSelectQuery(parseAdminOrderListQuery({ search: 'A%_\\B' }))

  assert.deepEqual(built.values, ['%a\\%\\_\\\\b%', '%a\\%\\_\\\\b%', 51, 0])
})

test('search combines with all status filters and carries the cursor offset', () => {
  const { parseAdminOrderListQuery, buildAdminOrderSelectQuery } = orderQuery()
  const after = Buffer.from('50').toString('base64url')
  const built = buildAdminOrderSelectQuery(parseAdminOrderListQuery({
    after,
    search: 'Order',
    fulfillment: 'unfulfilled',
    payment: 'paid',
    refund: 'none',
    sort: 'total_high',
  }))

  assert.match(built.sql, /WHERE \(.*LOWER\(order_number\).*LOWER\(email\).*\) AND fulfillment_status = \? AND payment_status = \? AND refund_status = \?/)
  assert.deepEqual(built.values, ['%order%', '%order%', 'unfulfilled', 'paid', 'none', 51, 50])
  assert.match(built.sql, /ORDER BY total_paise DESC, created_at DESC, id DESC LIMIT \? OFFSET \?$/)
})

test('order query rejects invalid status, sort, and oversized search values', () => {
  const { parseAdminOrderListQuery } = orderQuery()
  const isQueryError = (error: unknown) => error instanceof Error && error.name === 'InvalidOrderListQueryError'

  assert.throws(() => parseAdminOrderListQuery({ fulfillment: 'paid OR 1=1' }), isQueryError)
  assert.throws(() => parseAdminOrderListQuery({ payment: 'DROP TABLE orders' }), isQueryError)
  assert.throws(() => parseAdminOrderListQuery({ refund: 'unknown' }), isQueryError)
  assert.throws(() => parseAdminOrderListQuery({ sort: 'created_at; DROP TABLE orders' }), isQueryError)
  assert.throws(() => parseAdminOrderListQuery({ search: 'x'.repeat(121) }), isQueryError)
})
