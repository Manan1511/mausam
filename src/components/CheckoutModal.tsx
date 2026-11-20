import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useCart } from '../context/cartContextDef'
import { ApiClientError } from '../services/apiClient'
import { checkoutApi, type CheckoutAddress, type CheckoutAttempt, type CheckoutDetails, type CheckoutQuote } from '../services/checkoutApi'
import { customerApi, type CustomerAddress } from '../services/customerApi'
import { formatMoney } from '../utils/cartUtils'
import { useModalFocus } from '../hooks/useModalFocus'
import { BotanicalBloomMark } from './BotanicalGraphics'

const RAZORPAY_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js'

interface RazorpaySuccessResponse {
  razorpay_order_id: string
  razorpay_payment_id: string
  razorpay_signature: string
}

interface RazorpayFailureResponse {
  error?: { description?: string }
}

interface RazorpayInstance {
  open(): void
  on(event: 'payment.failed', callback: (response: RazorpayFailureResponse) => void): void
}

interface RazorpayOptions {
  key: string
  amount: number
  currency: 'INR'
  name: string
  description: string
  order_id: string
  prefill: { name: string; email: string; contact: string }
  theme: { color: string }
  handler(response: RazorpaySuccessResponse): void
  modal: { ondismiss(): void }
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance
  }
}

interface CheckoutForm {
  email: string
  phone: string
  recipientName: string
  line1: string
  line2: string
  city: string
  state: string
  postalCode: string
}

const EMPTY_FORM: CheckoutForm = {
  email: '',
  phone: '',
  recipientName: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  postalCode: '',
}

function toCheckoutDetails(form: CheckoutForm): CheckoutDetails {
  const address: CheckoutAddress = {
    recipientName: form.recipientName,
    phone: form.phone,
    line1: form.line1,
    line2: form.line2,
    city: form.city,
    state: form.state,
    postalCode: form.postalCode,
    countryCode: 'IN',
    isDefault: false,
  }
  return { email: form.email, phone: form.phone, address }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Checkout could not be completed. Please try again.'
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function money(value: string): string {
  return formatMoney(value, 'INR')
}

export default function CheckoutModal() {
  const { isCheckoutOpen, closeCheckout, openCart, mode, checkoutCartId } = useCart()
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useModalFocus<HTMLDivElement>({
    open: isCheckoutOpen,
    onClose: () => { if (!busy) closeCheckout() },
    initialFocusRef: closeButtonRef,
    restoreFocusSelector: '[data-cart-trigger]',
  })
  const [form, setForm] = useState<CheckoutForm>(EMPTY_FORM)
  const [savedAddresses, setSavedAddresses] = useState<CustomerAddress[]>([])
  const [selectedAddressId, setSelectedAddressId] = useState('')
  const [quote, setQuote] = useState<CheckoutQuote | null>(null)
  const [attempt, setAttempt] = useState<CheckoutAttempt | null>(null)
  const [retryDismissedPayment, setRetryDismissedPayment] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [sdkReady, setSdkReady] = useState(() => Boolean(window.Razorpay))
  const [sdkError, setSdkError] = useState(false)

  useEffect(() => {
    if (!isCheckoutOpen) return
    let cancelled = false
    void customerApi.session().then(async ({ user }) => {
      if (!user || user.role !== 'customer' || !user.emailVerified) return
      const addresses = await customerApi.addresses()
      if (cancelled) return
      setSavedAddresses(addresses)
      const preferred = addresses.find((address) => address.isDefault) ?? addresses[0]
      setSelectedAddressId(preferred?.id ?? '')
      setForm((current) => {
        const hasDeliveryDetails = Boolean(current.recipientName || current.line1 || current.postalCode)
        if (hasDeliveryDetails) return current.email ? current : { ...current, email: user.email }
        if (!preferred) return { ...current, email: current.email || user.email }
        return {
          email: current.email || user.email,
          phone: preferred.phone,
          recipientName: preferred.recipientName,
          line1: preferred.line1,
          line2: preferred.line2,
          city: preferred.city,
          state: preferred.state,
          postalCode: preferred.postalCode,
        }
      })
    }).catch(() => {
      // Account data is optional at checkout; guest entry remains available.
    })
    return () => { cancelled = true }
  }, [isCheckoutOpen])

  useEffect(() => {
    if (!isCheckoutOpen || mode === 'preview' || window.Razorpay) return
    let script = document.querySelector<HTMLScriptElement>(`script[src="${RAZORPAY_SCRIPT}"]`)
    let created = false
    if (!script) {
      script = document.createElement('script')
      script.src = RAZORPAY_SCRIPT
      script.async = true
      script.referrerPolicy = 'strict-origin-when-cross-origin'
      created = true
    }
    const onLoad = () => { setSdkReady(Boolean(window.Razorpay)); setSdkError(!window.Razorpay) }
    const onError = () => { setSdkReady(false); setSdkError(true) }
    script.addEventListener('load', onLoad)
    script.addEventListener('error', onError)
    if (created) document.head.append(script)
    return () => {
      script?.removeEventListener('load', onLoad)
      script?.removeEventListener('error', onError)
    }
  }, [isCheckoutOpen, mode])

  function updateField(field: keyof CheckoutForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
    if (['recipientName', 'phone', 'line1', 'line2', 'city', 'state', 'postalCode'].includes(field)) setSelectedAddressId('')
    if (!attempt || !['creating', 'pending', 'authorized', 'uncertain', 'reconciliation_required'].includes(attempt.status)) {
      setQuote(null)
      setAttempt(null)
    }
    setMessage(null)
  }

  function selectSavedAddress(addressId: string) {
    setSelectedAddressId(addressId)
    const saved = savedAddresses.find((address) => address.id === addressId)
    if (!saved) return
    setForm((current) => ({
      ...current,
      phone: saved.phone,
      recipientName: saved.recipientName,
      line1: saved.line1,
      line2: saved.line2,
      city: saved.city,
      state: saved.state,
      postalCode: saved.postalCode,
    }))
    if (!attempt || !['creating', 'pending', 'authorized', 'uncertain', 'reconciliation_required'].includes(attempt.status)) {
      setQuote(null)
      setAttempt(null)
    }
    setMessage(null)
  }

  async function reviewTotal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!checkoutCartId) {
      setMessage('Your bag could not be found. Close checkout, refresh the page, and try again.')
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const result = await checkoutApi.quote(toCheckoutDetails(form), checkoutCartId)
      setQuote(result.quote)
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function refreshAttempt(attemptId: string): Promise<CheckoutAttempt | null> {
    for (let index = 0; index < 5; index += 1) {
      if (index > 0) await sleep(1_500)
      try {
        const current = await checkoutApi.attempt(attemptId)
        setAttempt(current)
        if (!['creating', 'pending', 'authorized', 'uncertain', 'reconciliation_required'].includes(current.status)) return current
      } catch {
        // Keep the pending state visible; the shopper can check again without creating a duplicate payment.
      }
    }
    return null
  }

  async function startPayment() {
    const paymentSdkReady = sdkReady || Boolean(window.Razorpay)
    if (!quote || !checkoutCartId || busy) return
    if (!paymentSdkReady || !window.Razorpay) {
      setMessage(sdkError ? 'Secure payment could not be loaded. Check your connection and try again.' : 'Secure payment is loading. Please try again in a moment.')
      return
    }
    setBusy(true)
    setRetryDismissedPayment(false)
    setMessage(null)
    try {
      const created = await checkoutApi.createOrder(toCheckoutDetails(form), checkoutCartId, quote.fingerprint)
      setAttempt(created)
      if (!created.keyId || !created.razorpayOrderId || !created.amountPaise) {
        setMessage('Payment status is being checked with Razorpay. Do not submit another payment while this check is in progress.')
        setBusy(false)
        const resolved = await refreshAttempt(created.attemptId)
        if (resolved?.paymentStatus === 'paid') setMessage(`Thank you. Order ${resolved.orderNumber} is confirmed.`)
        return
      }

      const payment = new window.Razorpay({
        key: created.keyId,
        amount: created.amountPaise,
        currency: 'INR',
        name: 'Mausam Artwork',
        description: `Order ${created.orderNumber}`,
        order_id: created.razorpayOrderId,
        prefill: { name: form.recipientName, email: form.email, contact: form.phone },
        theme: { color: '#1e1a17' },
        handler(response) {
          void checkoutApi.verify({
            attemptId: created.attemptId,
            razorpayOrderId: response.razorpay_order_id,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
          }).then(async (verified) => {
            setAttempt(verified)
            if (verified.paymentStatus === 'paid') setMessage(`Thank you. Order ${verified.orderNumber} is confirmed.`)
            else {
              setMessage('Razorpay is confirming your payment. Please keep this page open while we check the final status.')
              const resolved = await refreshAttempt(created.attemptId)
              if (resolved?.paymentStatus === 'paid') setMessage(`Thank you. Order ${resolved.orderNumber} is confirmed.`)
            }
          }).catch(async (error: unknown) => {
            setMessage(`${errorMessage(error)} We are checking the payment status before allowing another attempt.`)
            const resolved = await refreshAttempt(created.attemptId)
            if (resolved?.paymentStatus === 'paid') setMessage(`Thank you. Order ${resolved.orderNumber} is confirmed.`)
          })
        },
        modal: {
          ondismiss() {
            setRetryDismissedPayment(true)
            setMessage('Payment was not confirmed. You can retry this checkout; we will check its payment status first. Your bag stays reserved while the attempt is active.')
            void refreshAttempt(created.attemptId)
          },
        },
      })
      payment.on('payment.failed', (response) => {
        setMessage(response.error?.description || 'Payment did not complete. We are checking the final status before you retry.')
        void refreshAttempt(created.attemptId)
      })
      payment.open()
    } catch (error) {
      if (error instanceof ApiClientError && error.payload && typeof error.payload === 'object' &&
        'quote' in error.payload && error.payload.quote) {
        setQuote(error.payload.quote as CheckoutQuote)
        setMessage('The total changed while checkout was open. Review the updated amount before continuing.')
      } else {
        setMessage(errorMessage(error))
      }
    } finally {
      setBusy(false)
    }
  }

  function returnToBag() {
    closeCheckout()
    openCart()
  }

  const paymentSdkReady = sdkReady || Boolean(window.Razorpay)

  return (
    <div
      ref={dialogRef}
      className={`fixed inset-0 z-50 overflow-hidden transition-[visibility] duration-300 ${isCheckoutOpen ? 'visible pointer-events-auto' : 'invisible pointer-events-none'}`}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
      aria-hidden={!isCheckoutOpen}
      inert={!isCheckoutOpen}
    >
      <button
        type="button"
        onClick={() => { if (!busy) closeCheckout() }}
        className={`fixed inset-0 h-full w-full border-0 bg-ink/60 backdrop-blur-[3px] transition-opacity duration-300 ${isCheckoutOpen ? 'opacity-100' : 'opacity-0'}`}
        aria-label="Close checkout"
        tabIndex={-1}
      />
      <div className="flex h-full items-center justify-center p-2 sm:p-4">
        <section
          className={`relative max-h-[calc(100dvh-1rem)] w-full max-w-4xl overflow-y-auto overscroll-contain border border-border bg-cream shadow-2xl transition-all duration-300 sm:max-h-[calc(100dvh-2rem)] ${isCheckoutOpen ? 'scale-100 opacity-100' : 'scale-95 opacity-0'}`}
        >
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-cream px-5 py-3 sm:px-6">
            <div>
              <span className="mb-1 flex items-center gap-1.5 text-[11px] uppercase tracking-[0.2em] text-gold">
                <BotanicalBloomMark className="h-4 w-4 shrink-0" />
                {mode === 'preview' ? 'Atelier Preview' : mode === 'test' ? 'Test Checkout' : 'Secure Checkout'}
              </span>
              <h2 id="checkout-modal-title" className="m-0 font-serif text-2xl font-medium text-ink">
                {attempt?.paymentStatus === 'paid' ? 'Order confirmed' : mode === 'preview' ? 'Checkout preview' : 'Delivery details'}
              </h2>
            </div>
            <button ref={closeButtonRef} type="button" onClick={() => { if (!busy) closeCheckout() }} disabled={busy} className="inline-flex min-h-11 min-w-11 items-center justify-center text-ink/60 transition-colors hover:bg-beige hover:text-ink disabled:opacity-50" aria-label="Close checkout">
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>

          {mode === 'preview' ? (
            <div className="p-6 sm:p-8">
              <p className="m-0 text-sm font-light leading-relaxed text-muted">This is a browsing preview. No order is created, and no payment or delivery details are collected.</p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <button type="button" onClick={returnToBag} className="flex-1 bg-ink py-3 text-xs font-medium uppercase tracking-[0.12em] text-cream transition-colors hover:bg-gold">Return to my bag</button>
                <button type="button" onClick={closeCheckout} className="flex-1 border border-ink py-3 text-xs font-medium uppercase tracking-[0.12em] text-ink transition-colors hover:bg-beige">Continue browsing</button>
              </div>
            </div>
          ) : attempt?.paymentStatus === 'paid' ? (
            <div className="p-6 sm:p-8">
              <p className="m-0 text-sm leading-7 text-muted">Your payment has been confirmed. Please save your order details for your records.</p>
              <p className="mt-4 border-y border-border py-4 font-serif text-xl text-ink">Order {attempt.orderNumber}</p>
              <button type="button" onClick={closeCheckout} className="mt-5 w-full bg-ink py-3 text-xs uppercase tracking-[0.12em] text-cream">Continue browsing</button>
            </div>
          ) : (
            <div className="grid gap-0 md:grid-cols-[1.3fr_.7fr]">
              <form onSubmit={(event) => void reviewTotal(event)} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-6">
                <p className="m-0 text-xs leading-5 text-muted sm:col-span-2">India delivery · Share the details for your parcel and we’ll confirm the complete total before payment.</p>
                {savedAddresses.length > 0 && <label className="block text-xs font-medium text-ink sm:col-span-2">Use a saved address
                  <select value={selectedAddressId} onChange={(event) => selectSavedAddress(event.target.value)} className="mt-1.5 min-h-12 w-full border border-border bg-white px-3 text-base outline-none focus:border-gold">
                    <option value="">Enter a new delivery address</option>
                    {savedAddresses.map((saved) => <option key={saved.id} value={saved.id}>{saved.recipientName} · {saved.city} · {saved.postalCode}{saved.isDefault ? ' (default)' : ''}</option>)}
                  </select>
                </label>}
                <label className="block text-xs font-medium text-ink sm:col-span-2">Email for order updates
                  <input type="email" autoComplete="email" required maxLength={320} value={form.email} onChange={(event) => updateField('email', event.target.value)} className="mt-1.5 min-h-12 w-full border border-border bg-white px-3 text-base outline-none focus:border-gold" />
                </label>
                <label className="block text-xs font-medium text-ink">Recipient name
                  <input type="text" autoComplete="name" required maxLength={160} value={form.recipientName} onChange={(event) => updateField('recipientName', event.target.value)} className="mt-1.5 min-h-12 w-full border border-border bg-white px-3 text-base outline-none focus:border-gold" />
                </label>
                <label className="block text-xs font-medium text-ink">Phone number
                  <input type="tel" autoComplete="tel" inputMode="tel" required maxLength={24} value={form.phone} onChange={(event) => updateField('phone', event.target.value)} className="mt-1.5 min-h-12 w-full border border-border bg-white px-3 text-base outline-none focus:border-gold" />
                </label>
                <label className="block text-xs font-medium text-ink">Address line 1
                  <input type="text" autoComplete="address-line1" required maxLength={240} value={form.line1} onChange={(event) => updateField('line1', event.target.value)} className="mt-1.5 min-h-12 w-full border border-border bg-white px-3 text-base outline-none focus:border-gold" />
                </label>
                <label className="block text-xs font-medium text-ink">Address line 2 <span className="font-normal text-muted">(optional)</span>
                  <input type="text" autoComplete="address-line2" maxLength={240} value={form.line2} onChange={(event) => updateField('line2', event.target.value)} className="mt-1.5 min-h-12 w-full border border-border bg-white px-3 text-base outline-none focus:border-gold" />
                </label>
                <div className="grid grid-cols-1 gap-3 sm:col-span-2 sm:grid-cols-3">
                  <label className="block text-xs font-medium text-ink">City
                    <input type="text" autoComplete="address-level2" required maxLength={120} value={form.city} onChange={(event) => updateField('city', event.target.value)} className="mt-1.5 min-h-12 w-full border border-border bg-white px-3 text-base outline-none focus:border-gold" />
                  </label>
                  <label className="block text-xs font-medium text-ink">State
                    <input type="text" autoComplete="address-level1" required maxLength={120} value={form.state} onChange={(event) => updateField('state', event.target.value)} className="mt-1.5 min-h-12 w-full border border-border bg-white px-3 text-base outline-none focus:border-gold" />
                  </label>
                  <label className="block text-xs font-medium text-ink">PIN code
                  <input type="text" autoComplete="postal-code" inputMode="numeric" pattern="[1-9][0-9]{5}" required maxLength={6} value={form.postalCode} onChange={(event) => updateField('postalCode', event.target.value)} className="mt-1.5 min-h-12 w-full border border-border bg-white px-3 text-base outline-none focus:border-gold" />
                  </label>
                </div>
                <button type="submit" disabled={busy} className="min-h-11 w-full bg-ink py-3 text-xs font-medium uppercase tracking-[0.14em] text-cream transition-colors hover:bg-gold disabled:cursor-wait disabled:opacity-60 sm:col-span-2">
                  {busy ? 'Checking delivery…' : quote ? 'Refresh delivery total' : 'Review delivery total'}
                </button>
              </form>

              <aside className="border-t border-border bg-beige/40 p-4 sm:p-6 md:border-l md:border-t-0">
                <h3 className="m-0 font-serif text-xl font-medium text-ink">Your order</h3>
                {quote ? (
                  <>
                    <ul className="mt-4 space-y-3 border-y border-border py-4">
                      {quote.items.map((item) => <li key={item.variantId} className="flex justify-between gap-3 text-xs"><span className="min-w-0 text-ink">{item.title} <span className="text-muted">· {item.variantTitle} × {item.quantity}</span></span><span className="shrink-0">{money(item.lineTotal)}</span></li>)}
                    </ul>
                    <dl className="mt-4 space-y-2 text-xs text-muted">
                      <div className="flex justify-between"><dt>Subtotal</dt><dd className="m-0 text-ink">{money(quote.subtotal)}</dd></div>
                      <div className="flex justify-between"><dt>Delivery</dt><dd className="m-0 text-ink">{money(quote.shipping)}</dd></div>
                      <div className="flex justify-between"><dt>Tax</dt><dd className="m-0 text-ink">{money(quote.tax)}</dd></div>
                      <div className="flex justify-between border-t border-border pt-3 font-serif text-lg text-ink"><dt>Total</dt><dd className="m-0">{money(quote.total)}</dd></div>
                    </dl>
                    <button type="button" onClick={() => void startPayment()} disabled={busy || !paymentSdkReady || Boolean(attempt && ['creating', 'authorized', 'uncertain', 'reconciliation_required'].includes(attempt.status)) || Boolean(attempt?.status === 'pending' && !retryDismissedPayment)} className="mt-5 w-full bg-ink py-3.5 text-xs font-medium uppercase tracking-[0.14em] text-cream transition-colors hover:bg-gold disabled:cursor-not-allowed disabled:opacity-50">
                      {busy ? 'Preparing secure payment…' : retryDismissedPayment && attempt?.status === 'pending' ? 'Retry secure payment' : mode === 'test' ? 'Pay securely · test mode' : 'Continue to secure payment'}
                    </button>
                    {!paymentSdkReady && <p className="mt-2 text-center text-[11px] text-muted">{sdkError ? 'Payment window unavailable. Check your connection.' : 'Loading secure payment…'}</p>}
                    {attempt && ['creating', 'pending', 'authorized', 'uncertain', 'reconciliation_required'].includes(attempt.status) && (
                      <button type="button" onClick={() => void refreshAttempt(attempt.attemptId)} className="mt-3 w-full border border-border bg-white py-3 text-[11px] uppercase tracking-[0.1em] text-ink">Check payment status</button>
                    )}
                  </>
                ) : (
                  <p className="mt-3 text-xs leading-6 text-muted">Enter your delivery details to see shipping, tax, and the final price. The server verifies every item and amount.</p>
                )}
                <p className="mt-5 border-t border-border pt-4 text-[11px] leading-5 text-muted">{mode === 'test' ? 'Test mode uses Razorpay test credentials; no live payment is collected.' : 'Payment is handled securely by Razorpay. Your items are reserved for 15 minutes during checkout.'}</p>
              </aside>
            </div>
          )}
          {message && mode !== 'preview' && (
            <div className="border-t border-border px-5 py-4 sm:px-8" role={attempt?.paymentStatus === 'paid' ? 'status' : 'alert'}>
              <p className="m-0 text-sm leading-6 text-ink">{message}</p>
              {attempt?.paymentStatus !== 'paid' && <a href="/login" className="mt-2 inline-block text-xs text-gold underline underline-offset-4">Sign in or create an account</a>}
            </div>
          )}
          {mode !== 'preview' && <div className="border-t border-border px-5 py-3 text-right sm:px-8"><button type="button" onClick={returnToBag} disabled={busy} className="text-xs uppercase tracking-[0.1em] text-muted underline underline-offset-4">Return to my bag</button></div>}
        </section>
      </div>
    </div>
  )
}
