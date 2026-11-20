import { useEffect, useState, type FormEvent } from 'react'
import { ApiClientError } from '../services/apiClient'
import { newsletterApi } from '../services/newsletterApi'
import { storefrontApi } from '../services/storefrontApi'
import { useCart } from '../context/cartContextDef'
import type { PublicStoreSettings } from '../types/commerce'
import { BotanicalDivider } from './BotanicalGraphics'

function whatsappHref(value: string): string {
  if (value.startsWith('https://')) return value
  const digits = value.replace(/\D/g, '')
  return `https://wa.me/${digits}`
}

export default function Footer() {
  const { mode } = useCart()
  const [settings, setSettings] = useState<PublicStoreSettings['contact'] | null>(null)
  const [settingsUnavailable, setSettingsUnavailable] = useState(false)
  const [email, setEmail] = useState('')
  const [newsletterMessage, setNewsletterMessage] = useState<string | null>(null)
  const [newsletterError, setNewsletterError] = useState<string | null>(null)
  const [subscribing, setSubscribing] = useState(false)

  useEffect(() => {
    if (mode === 'preview') return
    let active = true
    void Promise.resolve().then(async () => {
      try {
        const publicSettings = await storefrontApi.getPublicContact()
        if (active) setSettings(publicSettings)
      } catch {
        if (active) setSettingsUnavailable(true)
      }
    })
    return () => { active = false }
  }, [mode])

  async function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubscribing(true)
    setNewsletterMessage(null)
    setNewsletterError(null)
    try {
      setNewsletterMessage((await newsletterApi.subscribe(email)).message)
      setEmail('')
    } catch (cause) {
      setNewsletterError(cause instanceof ApiClientError ? cause.message : 'Subscription could not be saved. Please try again.')
    } finally {
      setSubscribing(false)
    }
  }

  return (
    <footer id="story" className="scroll-mt-28 border-t border-border bg-white px-4 pb-8 pt-12 sm:px-6 sm:pt-16 lg:px-10">
      <div className="mx-auto max-w-[1440px]">
        <BotanicalDivider className="mx-auto mb-9 h-8 w-52 text-gold/80 sm:mb-11" />
        <div className="mb-10 grid grid-cols-2 gap-x-6 gap-y-10 sm:gap-x-10 lg:mb-14 lg:grid-cols-[1.5fr_0.8fr_0.9fr_1fr] lg:gap-12">
          <div className="col-span-2 lg:col-span-1">
            <a href="/" onClick={(event) => { if (window.location.pathname === '/') { event.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }) } }} className="mb-3 inline-flex font-serif text-2xl tracking-[0.04em] text-ink">Mausam Artwork</a>
            <p className="text-pretty mb-6 mt-0 max-w-[340px] text-[13px] leading-[1.8] text-muted">
              Handcrafted sculptural soy candles and bespoke everlasting bouquets, created as art and made to elevate
              your personal spaces.
            </p>
            <label htmlFor="newsletter-email" className="block text-xs text-muted">Email address for newsletter</label>
            <form onSubmit={(event) => void subscribe(event)} className="flex min-h-12 max-w-[360px] items-center border-b border-ink">
              <input
                id="newsletter-email"
                type="email"
                required
                autoComplete="email"
                maxLength={320}
                placeholder="Your email address"
                aria-label="Email address for newsletter"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="min-w-0 flex-1 border-none bg-transparent py-2 font-sans text-sm text-ink outline-none placeholder:text-muted"
              />
              <button
                type="submit"
                disabled={subscribing}
                className="min-h-11 shrink-0 px-2 text-[11px] font-medium uppercase tracking-[0.1em] text-ink hover:text-muted disabled:opacity-50"
              >
                {subscribing ? 'Saving…' : 'Subscribe'}
              </button>
            </form>
            {newsletterMessage && <p className="mt-2 max-w-[340px] text-xs text-muted" role="status">{newsletterMessage}</p>}
            {newsletterError && <p className="mt-2 max-w-[340px] text-xs text-red-900" role="alert">{newsletterError}</p>}
          </div>
          <div>
            <h2 className="mb-4 mt-1 text-[11px] font-medium uppercase tracking-[0.14em] text-muted lg:mb-5">Explore</h2>
            <nav aria-label="Explore the store" className="flex flex-col gap-2 text-[13px]">
              <a href="/#shop" className="min-h-8 inline-flex items-center hover:text-muted">All products</a>
              <a href="/#shop/candles" className="min-h-8 inline-flex items-center hover:text-muted">Candles</a>
              <a href="/#shop/bouquets" className="min-h-8 inline-flex items-center hover:text-muted">Bouquets</a>
              <a href="/#shop/diffusers" className="min-h-8 inline-flex items-center hover:text-muted">Diffusers</a>
              <a href="/#shop/home-decor" className="min-h-8 inline-flex items-center hover:text-muted">Home décor</a>
              <a href="/gifting" className="min-h-8 inline-flex items-center hover:text-muted">Gifting</a>
            </nav>
          </div>
          <div>
            <h2 className="mb-4 mt-1 text-[11px] font-medium uppercase tracking-[0.14em] text-muted lg:mb-5">Customer care</h2>
            <nav aria-label="Customer care" className="flex flex-col gap-2 text-[13px]">
              <a href="/policies/shipping" className="min-h-8 inline-flex items-center hover:text-muted">Shipping &amp; delivery</a>
              <a href="/policies/returns" className="min-h-8 inline-flex items-center hover:text-muted">Returns &amp; refunds</a>
              <a href="/policies/privacy" className="min-h-8 inline-flex items-center hover:text-muted">Privacy policy</a>
              <a href="/policies/terms" className="min-h-8 inline-flex items-center hover:text-muted">Terms &amp; conditions</a>
              <a href="/account" className="min-h-8 inline-flex items-center hover:text-muted">My account</a>
              <a href="/order/lookup" className="min-h-8 inline-flex items-center hover:text-muted">Track an order</a>
            </nav>
          </div>
          <div>
            <h2 className="mb-4 mt-1 text-[11px] font-medium uppercase tracking-[0.14em] text-muted lg:mb-5">The atelier</h2>
            <nav aria-label="Atelier and contact" className="flex flex-col gap-2 text-[13px]">
              <a href="/#story" className="min-h-8 inline-flex items-center hover:text-muted">Our story</a>
              <a href="/gifting" className="min-h-8 inline-flex items-center hover:text-muted">Bespoke gifting</a>
              <a href="/workshops" className="min-h-8 inline-flex items-center hover:text-muted">Book a workshop</a>
              {settings?.email && <a href={`mailto:${settings.email}`} className="min-h-8 inline-flex items-center break-all hover:text-muted">Email customer care</a>}
              {settings?.phone && <a href={`tel:${settings.phone.replace(/[^+\d]/g, '')}`} className="min-h-8 inline-flex items-center hover:text-muted">Call the atelier</a>}
              {settings?.whatsapp && !settings.whatsapp.replace(/\D/g, '').endsWith('9876543210') && <a href={whatsappHref(settings.whatsapp)} target="_blank" rel="noopener noreferrer" className="min-h-8 inline-flex items-center hover:text-muted">WhatsApp</a>}
              {settingsUnavailable && mode !== 'preview' && <span className="text-xs leading-5 text-muted" role="status">Customer care details are temporarily unavailable.</span>}
            </nav>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
          <div className="text-[11px] text-muted">© 2026 Mausam Artwork. All rights reserved.</div>
          <div className="flex flex-wrap items-center gap-2.5">
            {['VISA', 'MASTERCARD', 'RUPAY', 'UPI'].map((label) => (
              <span
                key={label}
                className="border border-border px-2.5 py-1 text-[10px] tracking-[0.05em] text-muted"
              >
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </footer>
  )
}
