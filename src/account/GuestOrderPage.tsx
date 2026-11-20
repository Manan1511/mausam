import { useEffect, useState } from 'react'
import LoadingSkeleton from '../components/LoadingSkeleton'
import { customerApi, type CustomerOrder } from '../services/customerApi'
import { formatMoney } from '../utils/cartUtils'
import { BotanicalBloomMark, BotanicalDivider } from '../components/BotanicalGraphics'

type PageState = 'loading' | 'ready' | 'unavailable'

function statusLabel(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function safeHttpUrl(value: string | null): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

export default function GuestOrderPage() {
  const token = new URLSearchParams(window.location.search).get('token') ?? ''
  const [state, setState] = useState<PageState>('loading')
  const [order, setOrder] = useState<CustomerOrder | null>(null)
  const [message, setMessage] = useState('')

  useEffect(() => {
    void Promise.resolve().then(async () => {
      if (!token) throw new Error('This order link is invalid or has expired.')
      const result = await customerApi.guestOrder(token)
      setOrder(result)
      window.history.replaceState(null, '', '/order/lookup')
      setState('ready')
    }).catch((error: unknown) => {
      setMessage(error instanceof Error ? error.message : 'Order status could not be loaded.')
      window.history.replaceState(null, '', '/order/lookup')
      setState('unavailable')
    })
  }, [token])

  const trackingUrl = safeHttpUrl(order?.trackingUrl ?? null)

  return (
    <div className="min-h-[100dvh] bg-white text-ink">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex min-h-[68px] max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          <a href="/" className="inline-flex items-center gap-2 font-serif text-lg font-medium tracking-[0.06em] text-ink sm:text-xl" aria-label="Mausam Artwork home">
            <BotanicalBloomMark className="h-3.5 w-3.5 text-gold" />Mausam Artwork<BotanicalBloomMark className="h-3.5 w-3.5 text-gold" />
          </a>
          <nav className="flex items-center gap-4 text-xs uppercase tracking-[0.1em]">
            <a href="/" className="inline-flex min-h-11 items-center text-xs text-muted underline underline-offset-4">Continue shopping</a>
            <a href="/login" className="inline-flex min-h-11 items-center text-xs text-ink underline underline-offset-4">Sign in</a>
          </nav>
        </div>
      </header>
      <main className="mx-auto min-h-[65vh] w-full max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
        <p className="mb-3 text-[10px] uppercase tracking-[0.18em] text-gold">Order status</p>
        <h1 className="m-0 font-serif text-3xl font-normal sm:text-4xl">Your order, thoughtfully made</h1>
        {state === 'loading' && <LoadingSkeleton kind="text" label="Loading your order" />}
        {state === 'unavailable' && <p className="mt-7 border border-border bg-white p-5 text-sm text-muted" role="alert">{message}</p>}
        {state === 'ready' && order && (
          <article className="mt-7 border border-border bg-white p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
              <div><p className="m-0 text-[10px] uppercase tracking-[0.12em] text-muted">Order number</p><h2 className="mb-0 mt-1 font-serif text-xl">{order.orderNumber}</h2></div>
              <p className="m-0 font-serif text-xl">{formatMoney(order.total, order.currency)}</p>
            </div>
            <dl className="mt-5 grid gap-4 sm:grid-cols-3">
              {[
                ['Payment', order.paymentStatus],
                ['Refund', order.refundStatus],
                ['Fulfilment', order.fulfillmentStatus],
              ].map(([label, value]) => <div key={label}><dt className="text-[10px] uppercase tracking-[0.12em] text-muted">{label}</dt><dd className="mb-0 mt-1 text-sm">{statusLabel(value)}</dd></div>)}
            </dl>
            <ul className="mt-5 space-y-2 border-t border-border pt-5">
              {order.items.map((item, index) => <li key={`${item.title}-${index}`} className="flex justify-between gap-3 text-sm"><span>{item.title} · {item.variantTitle} × {item.quantity}</span><span className="shrink-0">{formatMoney((Number(item.unitPrice) * item.quantity).toFixed(2), order.currency)}</span></li>)}
            </ul>
            {(order.trackingNumber || trackingUrl) && <p className="mb-0 mt-5 text-sm text-muted">Tracking: {order.trackingNumber ?? 'Available'} {trackingUrl && <a href={trackingUrl} target="_blank" rel="noopener noreferrer" className="ml-2 text-gold underline underline-offset-4">Track parcel</a>}</p>}
          </article>
        )}
        <p className="mt-6 text-xs leading-6 text-muted">This private order link is intended for you. Keep it to yourself, or create an account to keep your order history together.</p>
      </main>
      <footer className="border-t border-border px-5 py-8 text-center text-[11px] text-muted">
        <BotanicalDivider className="mx-auto mb-5 h-7 w-44 text-gold/80" />
        © 2026 Mausam Artwork · Crafted with care in India
      </footer>
    </div>
  )
}
