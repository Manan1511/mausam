import { useEffect, useState, type FormEvent } from 'react'
import { ApiClientError } from '../services/apiClient'
import { newsletterApi } from '../services/newsletterApi'
import { storefrontApi } from '../services/storefrontApi'
import { useCart } from '../context/cartContextDef'
import type { PublicStoreSettings } from '../types/commerce'
import Button from './ui/Button'
import { Icon, type IconName } from './ui/icons'

function whatsappHref(value: string): string {
  if (value.startsWith('https://')) return value
  const digits = value.replace(/\D/g, '')
  return `https://wa.me/${digits}`
}

/** `showServices` adds the four-service strip under the help banner; the homepage leaves it out. */
export default function Footer({ showServices = true }: { showServices?: boolean }) {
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

  const whatsappUsable = settings?.whatsapp && !settings.whatsapp.replace(/\D/g, '').endsWith('9876543210')
  const contactHref = settings?.email ? `mailto:${settings.email}` : whatsappUsable && settings?.whatsapp ? whatsappHref(settings.whatsapp) : '/workshops'
  const contactExternal = contactHref.startsWith('https://')

  const services: Array<{ icon: IconName; title: string; text: string }> = [
    { icon: 'candle', title: 'Handcrafted Candles', text: 'Sculptural soy candles, poured by hand.' },
    { icon: 'cap', title: 'Candle Workshops', text: 'Learn, create and take home your own.' },
    { icon: 'gift', title: 'Custom Gifting', text: 'Bespoke gifts for every occasion.' },
    { icon: 'bag', title: 'Everlasting Bouquets', text: 'Floral keepsakes made to last.' },
  ]
  const linkClass = 'inline-flex min-h-9 items-center text-sm text-white/85 transition-all duration-200 hover:translate-x-1 hover:text-white'
  const headingClass = 'm-0 mb-3 text-xs font-medium uppercase tracking-[0.22em] text-white'

  return (
    <footer id="story" className="scroll-mt-28 bg-cream">
      <div className="mx-auto max-w-[1440px] px-4 pt-14 sm:px-8 sm:pt-20">
        <section aria-labelledby="footer-help" className="relative overflow-hidden rounded-2xl bg-cocoa text-white">
          <img src="/images/products/candle-floating-petal.webp" alt="" loading="lazy" decoding="async" className="absolute inset-y-0 right-0 h-full w-full object-cover object-center opacity-30 sm:w-3/5 sm:opacity-100 sm:[mask-image:linear-gradient(to_right,transparent,black_55%)]" />
          <div className="relative flex items-start gap-5 px-6 py-9 sm:gap-8 sm:px-12 sm:py-12 lg:px-16">
            <Icon name="candle" className="mt-2 hidden h-10 w-10 shrink-0 text-white/85 sm:block" />
            <div>
              <h2 id="footer-help" className="m-0 font-serif text-3xl font-medium text-white sm:text-4xl">We&apos;re Here to Help</h2>
              <p className="mb-5 mt-2 max-w-[32ch] font-serif text-lg leading-snug text-white/90">Questions about our candles, workshops or custom orders? We&apos;d love to hear from you.</p>
              <Button href={contactHref} variant="outline" className="min-h-10 border-white/80 px-5 text-sm text-white hover:bg-white hover:text-ink" {...(contactExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                Contact Us <Icon name="arrowUpRight" className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </section>

        {showServices && (
          <ul className="m-0 grid list-none grid-cols-1 gap-y-6 p-0 py-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0">
            {services.map((item, index) => (
              <li key={item.title} className={`flex items-center gap-4 lg:px-8 ${index > 0 ? 'lg:border-l lg:border-border' : 'lg:pl-0'}`}>
                <Icon name={item.icon} className="h-8 w-8 shrink-0 text-ink" />
                <div>
                  <p className="m-0 font-serif text-xl font-medium text-ink">{item.title}</p>
                  <p className="m-0 mt-0.5 text-sm text-muted">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-8 border-t border-border py-10 md:grid-cols-[1fr_1.3fr_1fr] md:items-center md:gap-0">
          <div className="text-center md:text-left">
            <a href="/" onClick={(event) => { if (window.location.pathname === '/') { event.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }) } }} className="inline-flex flex-col items-center text-ink hover:text-ink md:items-start">
              <span className="font-serif text-4xl font-medium leading-none tracking-[0.26em]">MAUSAM</span>
              <span className="mt-2 text-[11px] font-medium uppercase leading-none tracking-[0.5em] text-gold">ARTWORK</span>
            </a>
          </div>
          <div className="md:border-l md:border-border md:px-10">
            <label htmlFor="newsletter-email" className="block font-serif text-2xl italic text-ink">Get in touch</label>
            <form onSubmit={(event) => void subscribe(event)} className="mt-2 flex min-h-12 max-w-[420px] items-center border-b border-ink">
              <input
                id="newsletter-email"
                type="email"
                required
                autoComplete="email"
                maxLength={320}
                placeholder="Your email address for the newsletter"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="min-w-0 flex-1 border-none bg-transparent py-2 font-sans text-sm text-ink outline-none placeholder:text-muted"
              />
              <button type="submit" disabled={subscribing} className="min-h-11 shrink-0 px-2 text-xs font-medium uppercase tracking-[0.12em] text-ink hover:text-maroon disabled:opacity-50">
                {subscribing ? 'Saving…' : 'Subscribe'}
              </button>
            </form>
            {newsletterMessage && <p className="mb-0 mt-2 text-xs text-muted" role="status">{newsletterMessage}</p>}
            {newsletterError && <p className="mb-0 mt-2 text-xs text-red-900" role="alert">{newsletterError}</p>}
          </div>
          <p className="m-0 text-center font-serif text-2xl italic leading-snug text-ink md:border-l md:border-border md:px-10">Candles, Bouquets &amp; Gifting for Every Occasion.</p>
        </div>
      </div>

      <div className="bg-cocoa px-4 py-10 sm:px-8">
        <div className="mx-auto grid max-w-[1440px] gap-8 sm:grid-cols-3 sm:gap-0">
          <nav aria-label="Shop" className="sm:pr-8">
            <h2 className={headingClass}>Shop</h2>
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:gap-x-6">
              <a href="/#shop" className={linkClass}>All products</a>
              <a href="/#shop/candles" className={linkClass}>Candles</a>
              <a href="/#shop/bouquets" className={linkClass}>Bouquets</a>
              <a href="/#shop/diffusers" className={linkClass}>Diffusers</a>
              <a href="/#shop/home-decor" className={linkClass}>Home décor</a>
            </div>
          </nav>
          <nav aria-label="Discover" className="sm:border-l sm:border-white/25 sm:px-8">
            <h2 className={headingClass}>Discover</h2>
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:gap-x-6">
              <a href="/#story" className={linkClass}>Our story</a>
              <a href="/workshops" className={linkClass}>Workshops</a>
              <a href="/gifting" className={linkClass}>Gifting</a>
              <a href="/account" className={linkClass}>My account</a>
              <a href="/order/lookup" className={linkClass}>Track an order</a>
            </div>
          </nav>
          <nav aria-label="Help and policies" className="sm:border-l sm:border-white/25 sm:pl-8">
            <h2 className={headingClass}>Help &amp; Policies</h2>
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:gap-x-6">
              <a href="/policies/shipping" className={linkClass}>Shipping &amp; delivery</a>
              <a href="/policies/returns" className={linkClass}>Returns &amp; refunds</a>
              <a href="/policies/privacy" className={linkClass}>Privacy Policy</a>
              <a href="/policies/terms" className={linkClass}>Terms &amp; Conditions</a>
              {settings?.phone && <a href={`tel:${settings.phone.replace(/[^+\d]/g, '')}`} className={linkClass}>Call the atelier</a>}
              {whatsappUsable && settings?.whatsapp && <a href={whatsappHref(settings.whatsapp)} target="_blank" rel="noopener noreferrer" className={linkClass}>WhatsApp</a>}
            </div>
            {settingsUnavailable && mode !== 'preview' && <p className="mb-0 mt-2 text-xs text-white/70" role="status">Customer care details are temporarily unavailable.</p>}
          </nav>
        </div>
        <p className="mx-auto mb-0 mt-8 max-w-[1440px] text-xs text-white/70">© 2026 Mausam Artwork. All rights reserved.</p>
      </div>
    </footer>
  )
}
