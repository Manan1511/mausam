import type { AdminOrderListFilters, AdminPageInfo } from './adminTypes.js'

export const EMPTY_ADMIN_ORDER_PAGE: AdminPageInfo = { hasNextPage: false, endCursor: null }

export function resetOrderListForCriteriaChange<T>(filters: AdminOrderListFilters): {
  filters: AdminOrderListFilters
  orders: T[]
  pageInfo: AdminPageInfo
} {
  return { filters, orders: [], pageInfo: EMPTY_ADMIN_ORDER_PAGE }
}

export async function runOrderMutationAndRefresh(
  mutate: () => Promise<void>,
  currentFilters: () => AdminOrderListFilters,
  refresh: (filters: AdminOrderListFilters) => Promise<void>,
  onUpdated?: () => void,
): Promise<void> {
  await mutate()
  onUpdated?.()
  await refresh(currentFilters())
}
