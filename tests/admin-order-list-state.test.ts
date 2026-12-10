import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AdminOrderListFilters } from '../src/admin/adminTypes.js'

interface OrderListStateModule {
  resetOrderListForCriteriaChange<T>(filters: AdminOrderListFilters): {
    filters: AdminOrderListFilters
    orders: T[]
    pageInfo: { hasNextPage: boolean; endCursor: string | null }
  }
  runOrderMutationAndRefresh(
    mutate: () => Promise<void>,
    currentFilters: () => AdminOrderListFilters,
    refresh: (filters: AdminOrderListFilters) => Promise<void>,
    onUpdated?: () => void,
  ): Promise<void>
}

const orderListStatePath: string = '../src/admin/orderListState.ts'
const loadedOrderListState = await import(orderListStatePath).catch(() => null)

function orderListState(): OrderListStateModule {
  assert.ok(loadedOrderListState, 'src/admin/orderListState.ts exports the order-list state helpers')
  return loadedOrderListState as OrderListStateModule
}

test('changing criteria clears old rows and cursor before loading the replacement page', () => {
  const nextFilters: AdminOrderListFilters = {
    search: 'MA-1042', fulfillment: 'shipped', payment: 'paid', refund: 'all', sort: 'oldest',
  }
  const result = orderListState().resetOrderListForCriteriaChange<{ id: string }>(nextFilters)

  assert.deepEqual(result, {
    filters: nextFilters,
    orders: [],
    pageInfo: { hasNextPage: false, endCursor: null },
  })
})

test('a mutation refresh reads the latest applied criteria after the mutation settles', async () => {
  const previousFilters: AdminOrderListFilters = {
    search: '', fulfillment: 'all', payment: 'all', refund: 'all', sort: 'newest',
  }
  const latestFilters: AdminOrderListFilters = {
    search: 'customer@example.com', fulfillment: 'processing', payment: 'paid', refund: 'none', sort: 'total_high',
  }
  const applied = { current: previousFilters }
  const refreshedWith: AdminOrderListFilters[] = []
  let finishMutation!: () => void
  const mutation = new Promise<void>((resolve) => { finishMutation = resolve })

  const refresh = orderListState().runOrderMutationAndRefresh(
    () => mutation,
    () => applied.current,
    async (filters) => { refreshedWith.push(filters) },
  )
  applied.current = latestFilters
  finishMutation()
  await refresh

  assert.deepEqual(refreshedWith, [latestFilters])
})
