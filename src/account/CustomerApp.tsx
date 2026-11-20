import { useCallback, useEffect, useState, type FormEvent } from 'react'
import LoadingSkeleton from '../components/LoadingSkeleton'
import { customerRouteForPath, type CustomerRoute } from './customerRoutes'
import { ApiClientError } from '../services/apiClient'
import { customerApi, type CustomerAddress, type CustomerOrder, type CustomerSession } from '../services/customerApi'
import { formatMoney } from '../utils/cartUtils'
import { BotanicalBloomMark, BotanicalDivider } from '../components/BotanicalGraphics'

type ViewState = 'loading' | 'ready' | 'unavailable'

interface AddressForm {
  recipientName: string
  phone: string
  line1: string
  line2: string
  city: string
  state: string
  postalCode: string
  isDefault: boolean
}

const EMPTY_ADDRESS: AddressForm = {
  recipientName: '', phone: '', line1: '', line2: '', city: '', state: '', postalCode: '', isDefault: true,
}

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : 'This request could not be completed. Please try again.'
}

function label(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function dateLabel(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(date)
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

function SiteFrame({ children, route }: { children: React.ReactNode; route: CustomerRoute }) {
  return (
    <div className="customer-shell min-h-[100dvh] bg-white text-ink">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex min-h-[68px] max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          <a href="/" className="inline-flex items-center gap-2 font-serif text-lg font-medium tracking-[0.06em] text-ink sm:text-xl" aria-label="Mausam Artwork home">
            <BotanicalBloomMark className="h-3.5 w-3.5 text-gold" />Mausam Artwork<BotanicalBloomMark className="h-3.5 w-3.5 text-gold" />
          </a>
          <nav className="flex items-center gap-4 text-xs uppercase tracking-[0.1em]">
            <a href="/" className="inline-flex min-h-11 items-center text-xs text-muted underline underline-offset-4">Continue shopping</a>
            {route !== 'account' && <a href="/login" className="inline-flex min-h-11 items-center text-xs text-ink underline underline-offset-4">Sign in</a>}
          </nav>
        </div>
      </header>
      {children}
      <footer className="border-t border-border px-5 py-8 text-center text-[11px] text-muted">
        <BotanicalDivider className="mx-auto mb-5 h-7 w-44 text-gold/80" />
        © 2026 Mausam Artwork · Crafted with care in India
      </footer>
    </div>
  )
}

function FormField({ label: fieldLabel, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block text-xs font-medium text-ink">
      {fieldLabel}
      <input {...props} className="mt-1.5 min-h-12 w-full border border-border bg-white px-3 text-base outline-none focus:border-gold disabled:bg-beige" />
    </label>
  )
}

export default function CustomerApp() {
  const route = customerRouteForPath(window.location.pathname) ?? 'login'
  const token = new URLSearchParams(window.location.search).get('token') ?? ''
  const [view, setView] = useState<ViewState>(route === 'account' ? 'loading' : 'ready')
  const [user, setUser] = useState<CustomerSession['user']>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [addresses, setAddresses] = useState<CustomerAddress[]>([])
  const [orders, setOrders] = useState<CustomerOrder[]>([])
  const [address, setAddress] = useState<AddressForm>(EMPTY_ADDRESS)
  const [addressBusy, setAddressBusy] = useState(false)

  const loadAccount = useCallback(async () => {
    try {
      const session = await customerApi.session()
      if (!session.user || session.user.role !== 'customer') {
        setUser(null)
        setView('ready')
        return
      }
      setUser(session.user)
      setEmail(session.user.email)
      if (!session.user.emailVerified) {
        setView('ready')
        return
      }
      await customerApi.claimGuestHistory()
      const [savedAddresses, customerOrders] = await Promise.all([customerApi.addresses(), customerApi.orders()])
      setAddresses(savedAddresses)
      setOrders(customerOrders)
      setView('ready')
    } catch (cause) {
      setError(messageFor(cause))
      setView(cause instanceof ApiClientError && cause.status === 503 ? 'unavailable' : 'ready')
    }
  }, [])

  useEffect(() => {
    if (route === 'account') void Promise.resolve().then(() => loadAccount())
    if (route === 'verify-email') {
      if (!token) return
      void customerApi.verifyEmail(token).then((result) => setNotice(result.message)).catch((cause: unknown) => setError(messageFor(cause))).finally(() => setBusy(false))
    }
  }, [loadAccount, route, token])

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      if (route === 'login') {
        await customerApi.login(email, password)
        window.location.assign('/account')
      } else if (route === 'register') {
        const result = await customerApi.register(email, password)
        setNotice(result.message)
        setPassword('')
      } else if (route === 'forgot-password') {
        const result = await customerApi.forgotPassword(email)
        setNotice(result.message)
      } else if (route === 'reset-password') {
        const result = await customerApi.resetPassword(token, password)
        setNotice(result.message)
        setPassword('')
      } else if (route === 'verify-email') {
        const result = await customerApi.verifyEmail(token)
        setNotice(result.message)
      }
    } catch (cause) {
      setError(messageFor(cause))
    } finally {
      setBusy(false)
    }
  }

  async function resendVerification() {
    setBusy(true)
    setError(null)
    setNotice(null)
    try { setNotice((await customerApi.resendVerification(email)).message) }
    catch (cause) { setError(messageFor(cause)) }
    finally { setBusy(false) }
  }

  async function signOut() {
    setBusy(true)
    try {
      await customerApi.logout()
      window.location.assign('/login')
    } catch (cause) {
      setError(messageFor(cause))
      setBusy(false)
    }
  }

  async function saveAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAddressBusy(true)
    setError(null)
    try {
      const created = await customerApi.createAddress({ ...address, countryCode: 'IN' })
      setAddress(EMPTY_ADDRESS)
      setAddresses((previous) => [created, ...previous.map((item) => created.isDefault ? { ...item, isDefault: false } : item)])
      setNotice('Delivery address saved.')
    } catch (cause) { setError(messageFor(cause)) }
    finally { setAddressBusy(false) }
  }

  async function makeDefault(saved: CustomerAddress) {
    setAddressBusy(true)
    setError(null)
    try {
      const { id: _id, ...details } = saved
      const updated = await customerApi.updateAddress(saved.id, { ...details, isDefault: true })
      setAddresses((previous) => previous.map((item) => item.id === updated.id ? updated : { ...item, isDefault: false }))
    } catch (cause) { setError(messageFor(cause)) }
    finally { setAddressBusy(false) }
  }

  async function removeAddress(saved: CustomerAddress) {
    setAddressBusy(true)
    setError(null)
    try {
      await customerApi.deleteAddress(saved.id)
      if (saved.isDefault) setAddresses(await customerApi.addresses())
      else setAddresses((previous) => previous.filter((item) => item.id !== saved.id))
      setNotice('Delivery address removed.')
    } catch (cause) { setError(messageFor(cause)) }
    finally { setAddressBusy(false) }
  }

  const pageTitle = route === 'login' ? 'Welcome back' : route === 'register' ? 'Create your account'
    : route === 'forgot-password' ? 'Recover your account' : route === 'reset-password' ? 'Choose a new password'
      : route === 'verify-email' ? 'Verify your email' : 'Your account'
  const authRoute = route !== 'account'
  const visibleError = error ?? (route === 'verify-email' && !token ? 'This verification link is missing its token.' : null)

  return (
    <SiteFrame route={route}>
      {authRoute ? (
        <main className="mx-auto w-full max-w-xl px-4 py-10 sm:px-8 sm:py-16">
          <section className="border border-border bg-white p-5 sm:p-9">
            <div className="mb-5 h-1 w-12 bg-gold" />
            <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-gold">Mausam Artwork · Customer care</p>
            <h1 className="m-0 font-serif text-3xl font-medium text-ink">{pageTitle}</h1>
            <p className="mt-3 text-sm leading-6 text-muted">
              {route === 'login' ? 'Sign in to view your orders and saved delivery addresses.'
                : route === 'register' ? 'Create a customer account for order updates and a more convenient checkout.'
                  : route === 'forgot-password' ? 'Enter your email and we’ll send a secure recovery link if an account exists.'
                    : route === 'reset-password' ? 'Choose a new password for your account.'
                      : 'We’ll confirm the email address linked to your account.'}
            </p>
            {visibleError && <p className="mt-5 border border-red-300 bg-red-50 px-3 py-3 text-sm text-red-900" role="alert">{visibleError}</p>}
            {notice && <p className="mt-5 border border-border bg-beige px-3 py-3 text-sm text-ink" role="status">{notice}</p>}
            {route === 'verify-email' ? (
              <div className="mt-6 flex flex-col gap-3">
                {token && !notice && !visibleError && <p className="text-sm text-muted" role="status">Verifying your email…</p>}
                <a href="/login" className="admin-primary-button min-h-12 w-full">Continue to sign in</a>
              </div>
            ) : (
              <form onSubmit={(event) => void submitAuth(event)} className="mt-6 space-y-4">
                {route !== 'reset-password' && <FormField label="Email address" type="email" autoComplete="email" required maxLength={320} value={email} onChange={(event) => setEmail(event.target.value)} />}
                {(route === 'login' || route === 'register' || route === 'reset-password') && <FormField label="Password" type="password" autoComplete={route === 'login' ? 'current-password' : 'new-password'} required minLength={12} maxLength={1024} value={password} onChange={(event) => setPassword(event.target.value)} />}
                <button type="submit" disabled={busy} className="admin-primary-button min-h-12 w-full disabled:opacity-60">
                  {busy ? 'Please wait…' : route === 'login' ? 'Sign in' : route === 'register' ? 'Create account' : route === 'forgot-password' ? 'Send recovery link' : 'Update password'}
                </button>
              </form>
            )}
            <div className="mt-6 flex flex-wrap gap-x-5 gap-y-3 border-t border-border pt-5 text-xs">
              {route !== 'login' && route !== 'verify-email' && <a href="/login" className="text-ink underline underline-offset-4">Sign in</a>}
              {route !== 'register' && route !== 'verify-email' && <a href="/register" className="text-ink underline underline-offset-4">Create account</a>}
              {(route === 'login' || route === 'register') && <a href="/forgot-password" className="text-muted underline underline-offset-4">Forgot password?</a>}
            </div>
          </section>
        </main>
      ) : (
        <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8 sm:py-12">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div><p className="mb-1 text-[10px] uppercase tracking-[0.2em] text-gold">Customer account</p><h1 className="m-0 font-serif text-3xl font-medium">{pageTitle}</h1>{user && <p className="mb-0 mt-2 text-sm text-muted">{user.email}</p>}</div>
            {user && <button type="button" onClick={() => void signOut()} disabled={busy} className="min-h-11 border border-border px-4 text-xs uppercase tracking-[0.1em] text-ink">Sign out</button>}
          </div>
          {view === 'loading' && <LoadingSkeleton kind="text" label="Loading your account" />}
          {view === 'unavailable' && <section className="border border-border bg-white p-6"><h2 className="m-0 font-serif text-2xl">Account temporarily unavailable</h2><p className="mt-3 text-sm text-muted">{error}</p><button type="button" onClick={() => { setError(null); setView('loading'); void loadAccount() }} className="admin-primary-button mt-4">Try again</button></section>}
          {view === 'ready' && !user && <section className="border border-border bg-white p-6 sm:p-8"><h2 className="m-0 font-serif text-2xl">Sign in to view your account</h2><p className="mt-3 text-sm text-muted">You can still place an order as a guest at checkout.</p><div className="mt-5 flex flex-wrap gap-3"><a href="/login" className="admin-primary-button">Sign in</a><a href="/register" className="admin-secondary-button">Create account</a></div></section>}
          {view === 'ready' && user && !user.emailVerified && <section className="border border-border bg-white p-6 sm:p-8"><h2 className="m-0 font-serif text-2xl">Verify your email to continue</h2><p className="mt-3 text-sm leading-6 text-muted">We sent a verification link to {user.email}. Your account’s orders and saved addresses are available once it is verified.</p>{notice && <p className="mt-4 text-sm" role="status">{notice}</p>}<button type="button" onClick={() => void resendVerification()} disabled={busy} className="admin-primary-button mt-5">Resend verification email</button></section>}
          {view === 'ready' && user?.emailVerified && (
            <>
              {error && <p className="mb-6 border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">{error}</p>}
              {notice && <p className="mb-6 border border-border bg-beige px-4 py-3 text-sm" role="status">{notice}</p>}
              <section className="mb-8">
                <div className="mb-4 flex items-baseline justify-between gap-3"><h2 className="m-0 font-serif text-2xl">Order history</h2><span className="text-xs text-muted">Payment and delivery are shown separately</span></div>
                {orders.length === 0 ? <p className="border border-border bg-white p-5 text-sm text-muted">No orders are linked to this account yet.</p> : <div className="space-y-4">{orders.map((order) => {
                  const trackingUrl = safeHttpUrl(order.trackingUrl)
                  return <article key={order.id} className="border border-border bg-white p-4 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4"><div><h3 className="m-0 font-serif text-lg">{order.orderNumber}</h3><p className="mb-0 mt-1 text-xs text-muted">Placed {dateLabel(order.createdAt)}</p></div><p className="m-0 font-serif text-lg">{formatMoney(order.total, order.currency)}</p></div>
                    <div className="mt-4 grid gap-4 sm:grid-cols-3"><div><p className="m-0 text-[10px] uppercase tracking-[0.12em] text-muted">Payment</p><p className="mb-0 mt-1 text-sm">{label(order.paymentStatus)}</p></div><div><p className="m-0 text-[10px] uppercase tracking-[0.12em] text-muted">Refund</p><p className="mb-0 mt-1 text-sm">{label(order.refundStatus)}</p></div><div><p className="m-0 text-[10px] uppercase tracking-[0.12em] text-muted">Fulfilment</p><p className="mb-0 mt-1 text-sm">{label(order.fulfillmentStatus)}</p></div></div>
                    <ul className="mt-4 space-y-2 border-t border-border pt-4">{order.items.map((item, index) => <li key={`${item.title}-${index}`} className="flex justify-between gap-3 text-xs"><span>{item.title} · {item.variantTitle} × {item.quantity}</span><span className="shrink-0">{formatMoney(Number(item.unitPrice) * item.quantity, order.currency)}</span></li>)}</ul>
                    {(order.trackingNumber || trackingUrl) && <p className="mb-0 mt-4 text-xs text-muted">Tracking: {order.trackingNumber ?? 'Available'} {trackingUrl && <a href={trackingUrl} target="_blank" rel="noopener noreferrer" className="ml-2 text-gold underline underline-offset-4">Track parcel</a>}</p>}
                  </article>
                })}</div>}
              </section>
              <section className="grid gap-8 lg:grid-cols-[1fr_1fr]">
                <div><h2 className="mb-4 font-serif text-2xl">Saved delivery addresses</h2>{addresses.length ? <ul className="space-y-3">{addresses.map((saved) => <li key={saved.id} className="border border-border bg-white p-4 text-sm"><div className="flex items-start justify-between gap-3"><div><p className="m-0 font-medium">{saved.recipientName} {saved.isDefault && <span className="ml-2 text-[10px] uppercase tracking-[0.1em] text-gold">Default</span>}</p><p className="mb-0 mt-2 leading-6 text-muted">{saved.line1}{saved.line2 ? `, ${saved.line2}` : ''}<br />{saved.city}, {saved.state} {saved.postalCode}<br />{saved.phone}</p></div><div className="flex flex-col items-end gap-2">{!saved.isDefault && <button type="button" disabled={addressBusy} onClick={() => void makeDefault(saved)} className="text-xs text-gold underline underline-offset-4">Make default</button>}<button type="button" disabled={addressBusy} onClick={() => void removeAddress(saved)} className="text-xs text-muted underline underline-offset-4">Remove</button></div></div></li>)}</ul> : <p className="border border-border bg-white p-4 text-sm text-muted">No saved addresses yet.</p>}</div>
                <form onSubmit={(event) => void saveAddress(event)} className="space-y-3 border border-border bg-white p-4 sm:p-6"><h2 className="m-0 font-serif text-2xl">Add an address</h2><FormField label="Recipient name" required maxLength={160} value={address.recipientName} onChange={(event) => setAddress((current) => ({ ...current, recipientName: event.target.value }))} /><FormField label="Phone" required type="tel" inputMode="tel" maxLength={24} value={address.phone} onChange={(event) => setAddress((current) => ({ ...current, phone: event.target.value }))} /><FormField label="Address line 1" required maxLength={240} value={address.line1} onChange={(event) => setAddress((current) => ({ ...current, line1: event.target.value }))} /><FormField label="Address line 2 (optional)" maxLength={240} value={address.line2} onChange={(event) => setAddress((current) => ({ ...current, line2: event.target.value }))} /><div className="grid gap-3 sm:grid-cols-2"><FormField label="City" required maxLength={120} value={address.city} onChange={(event) => setAddress((current) => ({ ...current, city: event.target.value }))} /><FormField label="State" required maxLength={120} value={address.state} onChange={(event) => setAddress((current) => ({ ...current, state: event.target.value }))} /></div><FormField label="PIN code" required inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} value={address.postalCode} onChange={(event) => setAddress((current) => ({ ...current, postalCode: event.target.value }))} /><label className="flex items-center gap-2 py-1 text-xs"><input type="checkbox" checked={address.isDefault} onChange={(event) => setAddress((current) => ({ ...current, isDefault: event.target.checked }))} />Set as default address</label><button type="submit" disabled={addressBusy} className="admin-primary-button min-h-12 w-full">{addressBusy ? 'Saving…' : 'Save address'}</button></form>
              </section>
            </>
          )}
        </main>
      )}
    </SiteFrame>
  )
}
