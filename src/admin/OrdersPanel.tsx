import { useEffect, useRef, useState, type FormEvent } from 'react'
import { formatMoney } from '../utils/cartUtils'
import { AdminApiError, adminApi } from './adminApi'
import { canCancelOrder, cancellationRefundNotice } from './orderActions'
import { EMPTY_ADMIN_ORDER_PAGE, resetOrderListForCriteriaChange, runOrderMutationAndRefresh } from './orderListState'
import type { AdminOrder, AdminOrderListFilters } from './adminTypes'

const DEFAULT_ORDER_FILTERS: AdminOrderListFilters = {
  search: '', fulfillment: 'all', payment: 'all', refund: 'all', sort: 'newest',
}
type OrderAction = 'processing' | 'shipped' | 'delivered' | 'cancelled'
interface FulfillmentDraft { trackingNumber: string; trackingUrl: string; reason: string }

function label(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function textField(order: AdminOrder, field: string): string {
  const value = order.address?.[field]
  return typeof value === 'string' ? value : ''
}

function addressLines(order: AdminOrder): string[] {
  const line1 = textField(order, 'line1')
  const line2 = textField(order, 'line2')
  const city = textField(order, 'city')
  const state = textField(order, 'state')
  const postalCode = textField(order, 'postalCode')
  return [
    textField(order, 'recipientName'),
    [line1, line2].filter(Boolean).join(', '),
    [city, state, postalCode].filter(Boolean).join(', '),
    order.phone,
  ].filter(Boolean)
}

function canShip(order: AdminOrder): boolean {
  return ['unfulfilled', 'processing'].includes(order.fulfillmentStatus) && ['paid', 'partially_refunded'].includes(order.paymentStatus)
}

export default function OrdersPanel() {
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [pageInfo, setPageInfo] = useState(EMPTY_ADMIN_ORDER_PAGE)
  const [filters, setFilters] = useState(DEFAULT_ORDER_FILTERS)
  const filtersRef = useRef(DEFAULT_ORDER_FILTERS)
  const [searchDraft, setSearchDraft] = useState('')
  const [drafts, setDrafts] = useState<Record<string, FulfillmentDraft>>({})
  const [restockDrafts, setRestockDrafts] = useState<Record<string, Record<string, string>>>({})
  const [loading, setLoading] = useState(true)
  const [savingOrder, setSavingOrder] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const requestSequence = useRef(0)

  async function loadOrders(after: string | null = null, append = false, selectedFilters = filters) {
    const requestId = ++requestSequence.current
    setLoading(true)
    setError(null)
    try {
      const result = await adminApi.getOrders(after, selectedFilters)
      if (requestId !== requestSequence.current) return
      setOrders((current) => append ? [...current, ...result.orders] : result.orders)
      setPageInfo(result.pageInfo)
    } catch (cause) {
      if (requestId === requestSequence.current) {
        setError(cause instanceof AdminApiError ? cause.message : 'Orders could not be loaded.')
      }
    } finally {
      if (requestId === requestSequence.current) setLoading(false)
    }
  }

  useEffect(() => { void Promise.resolve().then(() => loadOrders(null, false, DEFAULT_ORDER_FILTERS)) }, [])

  function applyFilters(patch: Partial<AdminOrderListFilters>) {
    const nextFilters = { ...filters, ...patch }
    const reset = resetOrderListForCriteriaChange<AdminOrder>(nextFilters)
    filtersRef.current = reset.filters
    setFilters(reset.filters)
    setOrders(reset.orders)
    setPageInfo(reset.pageInfo)
    setError(null)
    setNotice(null)
    void loadOrders(null, false, nextFilters)
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    applyFilters({ search: searchDraft.trim() })
  }

  function clearFilters() {
    setSearchDraft('')
    applyFilters(DEFAULT_ORDER_FILTERS)
  }

  const hasActiveFilters = Boolean(
    filters.search || searchDraft.trim() || filters.fulfillment !== 'all' || filters.payment !== 'all' ||
    filters.refund !== 'all' || filters.sort !== 'newest',
  )

  function draftFor(orderId: string): FulfillmentDraft {
    return drafts[orderId] ?? { trackingNumber: '', trackingUrl: '', reason: '' }
  }

  async function update(order: AdminOrder, action: OrderAction) {
    const draft = draftFor(order.id)
    if (action === 'cancelled' && !draft.reason.trim()) {
      setError('Add a cancellation reason before cancelling this order.')
      return
    }
    setSavingOrder(order.id)
    setError(null)
    setNotice(null)
    try {
      await runOrderMutationAndRefresh(
        () => adminApi.updateOrderFulfillment(order.id, {
          action,
          ...(action === 'shipped' ? { trackingNumber: draft.trackingNumber, trackingUrl: draft.trackingUrl } : {}),
          ...(action === 'cancelled' ? { reason: draft.reason } : {}),
        }),
        () => filtersRef.current,
        (currentFilters) => loadOrders(null, false, currentFilters),
        () => setNotice(`${order.orderNumber} marked ${label(action).toLowerCase()}. Payment state was not changed.`),
      )
    } catch (cause) {
      setError(cause instanceof AdminApiError ? cause.message : 'Order fulfilment could not be updated.')
    } finally {
      setSavingOrder(null)
    }
  }

  async function restock(order: AdminOrder, refundId: string) {
    const quantities = restockDrafts[refundId] ?? {}
    const items = order.items.flatMap((item) => {
      if (!item.variantId) return []
      const quantity = Number(quantities[item.variantId] ?? 0)
      return Number.isSafeInteger(quantity) && quantity > 0 ? [{ variantId: item.variantId, quantity }] : []
    })
    if (!items.length) {
      setError('Enter a positive restock quantity for at least one returned item.')
      return
    }
    setSavingOrder(order.id)
    setError(null)
    setNotice(null)
    try {
      await runOrderMutationAndRefresh(
        () => adminApi.restockRefund(refundId, items),
        () => filtersRef.current,
        (currentFilters) => loadOrders(null, false, currentFilters),
        () => setNotice(`Refund stock for ${order.orderNumber} was restored and recorded in the inventory audit.`),
      )
    } catch (cause) {
      setError(cause instanceof AdminApiError ? cause.message : 'Refund stock could not be updated.')
    } finally {
      setSavingOrder(null)
    }
  }

  function updateDraft(orderId: string, patch: Partial<FulfillmentDraft>) {
    setDrafts((current) => ({ ...current, [orderId]: { ...(current[orderId] ?? { trackingNumber: '', trackingUrl: '', reason: '' }), ...patch } }))
  }

  return <section className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><h2 className="m-0 font-serif text-2xl">Orders</h2><p className="mb-0 mt-1 text-sm text-muted">Payment and manual fulfilment are tracked separately. Refunds are initiated in Razorpay.</p></div>
    </div>
    <div className="border border-border bg-white p-4 sm:p-5">
      <form onSubmit={submitSearch} aria-label="Search and sort orders">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(240px,2fr)_repeat(4,minmax(135px,1fr))_auto]">
          <label className="text-xs font-medium">Search orders<input type="search" value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} maxLength={120} className="admin-input mt-1 min-h-11" placeholder="Order number, email, or phone" /></label>
          <label className="text-xs font-medium">Fulfilment<select value={filters.fulfillment} onChange={(event) => applyFilters({ fulfillment: event.target.value as AdminOrderListFilters['fulfillment'] })} className="admin-input mt-1 min-h-11"><option value="all">All fulfilment</option><option value="unfulfilled">Unfulfilled</option><option value="processing">Processing</option><option value="shipped">Shipped</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option><option value="exception">Exception</option></select></label>
          <label className="text-xs font-medium">Payment<select value={filters.payment} onChange={(event) => applyFilters({ payment: event.target.value as AdminOrderListFilters['payment'] })} className="admin-input mt-1 min-h-11"><option value="all">All payment</option><option value="pending">Pending</option><option value="paid">Paid</option><option value="partially_refunded">Partially refunded</option><option value="refunded">Refunded</option><option value="failed">Failed</option><option value="payment_exception">Payment exception</option><option value="paid_inventory_exception">Paid inventory exception</option><option value="overpaid">Overpaid</option></select></label>
          <label className="text-xs font-medium">Refund<select value={filters.refund} onChange={(event) => applyFilters({ refund: event.target.value as AdminOrderListFilters['refund'] })} className="admin-input mt-1 min-h-11"><option value="all">All refunds</option><option value="none">No refund</option><option value="processing">Processing</option><option value="failed">Failed</option><option value="partially_refunded">Partially refunded</option><option value="refunded">Refunded</option><option value="exception">Exception</option></select></label>
          <label className="text-xs font-medium">Sort by<select value={filters.sort} onChange={(event) => applyFilters({ sort: event.target.value as AdminOrderListFilters['sort'] })} className="admin-input mt-1 min-h-11"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="total_high">Highest total</option><option value="total_low">Lowest total</option></select></label>
          <button type="submit" className="admin-primary-button min-h-11 self-end">Search</button>
        </div>
        <div className="mt-3 flex justify-end">
          <button type="button" onClick={clearFilters} disabled={!hasActiveFilters} className="min-h-10 px-3 text-xs text-muted underline underline-offset-4 disabled:cursor-not-allowed disabled:opacity-50">Clear filters</button>
        </div>
      </form>
    </div>
    {(error || notice) && <p className={`m-0 border px-4 py-3 text-sm ${error ? 'border-red-300 bg-red-50 text-red-900' : 'border-border bg-beige text-ink'}`} role={error ? 'alert' : 'status'}>{error ?? notice}</p>}
    {loading && <p className="border border-border bg-white p-5 text-sm text-muted" role="status">Loading orders…</p>}
    {!loading && orders.length === 0 && <div className="flex flex-wrap items-center justify-between gap-3 border border-border bg-white p-5 text-sm text-muted"><p className="m-0">No orders match this search and these filters.</p>{hasActiveFilters && <button type="button" onClick={clearFilters} className="admin-secondary-button min-h-10">Clear filters</button>}</div>}
    <div className="space-y-4">
      {orders.map((order) => {
        const savedAddress = addressLines(order)
        const draft = draftFor(order.id)
        const isSaving = savingOrder === order.id
        return <article key={order.id} className="border border-border bg-white p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
            <div><h3 className="m-0 font-serif text-xl">{order.orderNumber}</h3><p className="mb-0 mt-1 text-xs text-muted">{new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(order.createdAt))}</p></div>
            <div className="text-right"><p className="m-0 font-serif text-xl">{formatMoney(order.total, order.currency)}</p><p className="mb-0 mt-1 text-xs text-muted">{order.email} · {order.phone}</p></div>
          </div>
          <div className="mt-4 grid gap-5 md:grid-cols-[1fr_1fr]">
            <section><h4 className="m-0 text-[10px] uppercase tracking-[0.13em] text-muted">Payment</h4><p className="mb-0 mt-1 text-sm font-medium">{label(order.paymentStatus)}</p><p className="mb-0 mt-1 text-xs text-muted">Refund status · {label(order.refundStatus)}</p><dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-1 text-xs"><dt className="text-muted">Subtotal</dt><dd className="m-0 text-right">{formatMoney(order.subtotal, order.currency)}</dd><dt className="text-muted">Shipping</dt><dd className="m-0 text-right">{formatMoney(order.shipping, order.currency)}</dd><dt className="text-muted">Tax</dt><dd className="m-0 text-right">{formatMoney(order.tax, order.currency)}</dd></dl>{order.refunds.length > 0 && <div className="mt-3 border-t border-border pt-3"><p className="m-0 text-[10px] uppercase tracking-[0.12em] text-muted">Refunds</p><ul className="mb-0 mt-2 space-y-3 pl-4 text-xs">{order.refunds.map((refund) => <li key={refund.id}><p className="m-0">{label(refund.status)} · {formatMoney(refund.amount, order.currency)}{refund.restockedAt ? ' · Stock restored' : ''}</p>{refund.status === 'processed' && !refund.restockedAt && <div className="mt-2 space-y-2"><div className="space-y-2">{order.items.filter((item) => item.variantId).map((item) => <label key={item.variantId} className="flex items-center justify-between gap-3 text-[11px] text-muted"><span className="min-w-0 flex-1 truncate">{item.title} · {item.variantTitle} (max {item.quantity})</span><input aria-label={`Restock ${item.title} quantity for refund ${refund.id}`} type="number" min="0" max={item.quantity} step="1" value={restockDrafts[refund.id]?.[item.variantId ?? ''] ?? ''} onChange={(event) => setRestockDrafts((current) => ({ ...current, [refund.id]: { ...(current[refund.id] ?? {}), [item.variantId ?? '']: event.target.value } }))} className="admin-input min-h-9 w-20 px-2" /></label>)}</div><button type="button" disabled={isSaving} onClick={() => void restock(order, refund.id)} className="min-h-9 border border-border px-3 text-[11px] text-ink disabled:opacity-50">{isSaving ? 'Saving…' : 'Restore selected stock'}</button></div>}</li>)}</ul></div>}</section>
            <section><h4 className="m-0 text-[10px] uppercase tracking-[0.13em] text-muted">Delivery and fulfilment</h4><p className="mb-0 mt-1 text-sm font-medium">{label(order.fulfillmentStatus)}</p>{savedAddress.length > 0 && <address className="mt-2 not-italic text-xs leading-5 text-muted">{savedAddress.map((line) => <span key={line} className="block">{line}</span>)}</address>}{order.trackingNumber && <p className="mb-0 mt-2 text-xs">Tracking: {order.trackingNumber} {order.trackingUrl && <a href={order.trackingUrl} target="_blank" rel="noopener noreferrer" className="text-gold underline underline-offset-4">Open link</a>}</p>}{order.cancellationReason && <p className="mb-0 mt-2 text-xs text-muted">Cancellation: {order.cancellationReason}</p>}</section>
          </div>
          <ul className="mt-4 space-y-3 border-y border-border py-4">{order.items.map((item, index) => <li key={`${item.title}-${item.variantTitle}-${index}`} className="flex items-center gap-3 text-xs"><span className="min-w-0 flex-1">{item.title} · {item.variantTitle} × {item.quantity}{item.sku ? ` · ${item.sku}` : ''}</span><span className="shrink-0">{formatMoney(item.lineTotal, order.currency)}</span></li>)}</ul>
          {canShip(order) && <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-medium">Tracking number<input value={draft.trackingNumber} onChange={(event) => updateDraft(order.id, { trackingNumber: event.target.value })} maxLength={120} className="admin-input mt-1" placeholder="Optional" /></label><label className="text-xs font-medium">Tracking URL<input value={draft.trackingUrl} onChange={(event) => updateDraft(order.id, { trackingUrl: event.target.value })} maxLength={512} type="url" className="admin-input mt-1" placeholder="https://…" /></label></div>}
          {cancellationRefundNotice(order.paymentStatus, order.refundStatus) && <p className="mb-0 mt-3 text-xs text-amber-900">{cancellationRefundNotice(order.paymentStatus, order.refundStatus)}</p>}
          {canCancelOrder(order.fulfillmentStatus, order.paymentStatus, order.refundStatus) && <label className="mt-3 block text-xs font-medium">Cancellation reason<input value={draft.reason} onChange={(event) => updateDraft(order.id, { reason: event.target.value })} maxLength={500} className="admin-input mt-1" placeholder="Required only if cancelling" /></label>}
          <div className="mt-4 flex flex-wrap gap-2">
            {order.fulfillmentStatus === 'unfulfilled' && ['paid', 'partially_refunded'].includes(order.paymentStatus) && <button type="button" disabled={isSaving} onClick={() => void update(order, 'processing')} className="admin-secondary-button min-h-11">Mark processing</button>}
            {canShip(order) && <button type="button" disabled={isSaving} onClick={() => void update(order, 'shipped')} className="admin-primary-button min-h-11">{isSaving ? 'Saving…' : 'Mark shipped'}</button>}
            {order.fulfillmentStatus === 'shipped' && <button type="button" disabled={isSaving} onClick={() => void update(order, 'delivered')} className="admin-primary-button min-h-11">{isSaving ? 'Saving…' : 'Mark delivered'}</button>}
            {canCancelOrder(order.fulfillmentStatus, order.paymentStatus, order.refundStatus) && <button type="button" disabled={isSaving} onClick={() => void update(order, 'cancelled')} className="min-h-11 border border-red-300 px-4 text-xs text-red-800 disabled:opacity-60">Cancel order</button>}
            <span className="flex min-h-11 items-center text-xs text-muted">Stock restoration is separate and must be explicitly audited.</span>
          </div>
        </article>
      })}
    </div>
    {pageInfo.hasNextPage && <button type="button" onClick={() => void loadOrders(pageInfo.endCursor, true)} disabled={loading} className="admin-secondary-button min-h-11 w-full">Load more orders</button>}
  </section>
}
