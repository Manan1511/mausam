import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { useCart } from '../context/cartContextDef'
import { productPagePath, shopSearchHash } from './productGallery'
import { storefrontApi } from '../services/storefrontApi'
import type { StoreProduct } from '../types/commerce'
import LoadingSkeleton from './LoadingSkeleton'

const NAV_LINKS = [
  { href: '/#shop', label: 'Shop all' },
  { href: '/#shop/candles', label: 'Candles' },
  { href: '/#shop/bouquets', label: 'Bouquets' },
  { href: '/#shop/diffusers', label: 'Diffusers' },
  { href: '/#shop/home-decor', label: 'Home décor' },
  { href: '/gifting', label: 'Gifting' },
  { href: '/workshops', label: 'Book a workshop' },
]

const MOBILE_NAV_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/#shop', label: 'Shop' },
  { href: '/workshops', label: 'Book a workshop' },
]

function Icon({ name }: { name: 'menu' | 'search' | 'account' | 'bag' | 'close' }) {
  const paths = {
    menu: <><path d="M4 7h16M4 12h16M4 17h16" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.3" /><path d="m16 16 4 4" /></>,
    account: <><circle cx="12" cy="8" r="3.2" /><path d="M5.2 20a6.8 6.8 0 0 1 13.6 0" /></>,
    bag: <><path d="M5 8.5h14l1 12H4l1-12Z" /><path d="M9 8.5V6a3 3 0 0 1 6 0v2.5" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
  }
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">{paths[name]}</svg>
}

export default function Header({ onNavigateHome }: { onNavigateHome: () => void }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [search, setSearch] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const searchButtonRef = useRef<HTMLButtonElement>(null)
  const { totalItems, isCartOpen, openCart, products, status, mode } = useCart()
  const [remoteResults, setRemoteResults] = useState<StoreProduct[]>([])
  const [searchStatus, setSearchStatus] = useState<'loading' | 'ready' | 'unavailable'>('ready')
  const normalizedSearch = search.trim().toLocaleLowerCase()
  const results = useMemo(() => {
    if (!normalizedSearch) return []
    if (mode !== 'preview') return remoteResults
    return products.filter((product) => [product.title, product.subtitle, product.description, product.category]
      .filter(Boolean).join(' ').toLocaleLowerCase().includes(normalizedSearch)).slice(0, 5)
  }, [normalizedSearch, products, mode, remoteResults])

  useEffect(() => {
    if (!searchOpen || !normalizedSearch || mode === 'preview' || status !== 'ready') return
    let active = true
    setSearchStatus('loading')
    const timer = setTimeout(() => {
      void storefrontApi.getShopPage({ category: 'all', search: normalizedSearch.slice(0, 100), sort: 'featured', page: 0 }).then((result) => {
        if (active) { setRemoteResults(result.products.slice(0, 5)); setSearchStatus('ready') }
      }).catch(() => { if (active) { setRemoteResults([]); setSearchStatus('unavailable') } })
    }, 250)
    return () => { active = false; clearTimeout(timer) }
  }, [searchOpen, normalizedSearch, mode, status])

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus()
  }, [searchOpen])

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (searchOpen) searchButtonRef.current?.focus()
      else if (menuOpen) menuButtonRef.current?.focus()
      setMenuOpen(false)
      setSearchOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen, searchOpen])

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    window.location.assign(`/${shopSearchHash('all', search)}`)
    setSearchOpen(false)
    setMenuOpen(false)
  }

  function goHome(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onNavigateHome()
    setMenuOpen(false)
    setSearchOpen(false)
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-white text-ink">
      <div className="relative mx-auto flex min-h-16 max-w-[1440px] items-center justify-between gap-1 px-2 sm:min-h-[68px] sm:gap-2 sm:px-6 lg:px-10">
        <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-3 md:flex-none max-sm:flex-none">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMenuOpen((value) => !value)}
            aria-label={menuOpen ? 'Close shop menu' : 'Open shop menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-shop-menu"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center text-ink hover:bg-cream sm:h-11 sm:w-11 lg:hidden"
          >
            <Icon name={menuOpen ? 'close' : 'menu'} />
          </button>
          <a
            href="/"
            onClick={goHome}
            className="inline-flex min-w-0 items-center gap-1.5 truncate font-serif text-[15px] font-medium tracking-[0.045em] text-ink sm:whitespace-nowrap sm:text-[21px] sm:tracking-[0.07em] max-sm:absolute max-sm:left-1/2 max-sm:top-1/2 max-sm:max-w-[calc(100%-14rem)] max-sm:-translate-x-1/2 max-sm:-translate-y-1/2 max-sm:text-center max-sm:text-[14px]"
            aria-label="Mausam Artwork home"
          >
            <img
              src="/images/logo-icon.webp"
              alt=""
              width={44}
              height={44}
              className="mr-2 h-11 w-11 shrink-0 rounded-full border border-border object-cover max-sm:hidden"
            />
            <span className="truncate">Mausam Artwork</span>
          </a>
        </div>

        <nav aria-label="Main navigation" className="hidden items-center gap-3 text-[13px] lg:flex xl:gap-6">
          {NAV_LINKS.map((link) => <a key={link.href} href={link.href} className={`min-h-11 inline-flex items-center whitespace-nowrap text-ink hover:text-muted ${link.href === '/workshops' ? 'font-medium underline decoration-gold underline-offset-4' : ''}`}>{link.label}</a>)}
        </nav>

        <div className="flex shrink-0 items-center justify-end gap-0 sm:gap-1">
          <button
            ref={searchButtonRef}
            type="button"
            onClick={() => { setSearchOpen((value) => !value); setMenuOpen(false) }}
            aria-label={searchOpen ? 'Close search' : 'Search products'}
            aria-expanded={searchOpen}
            aria-controls="store-search-panel"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center text-ink hover:bg-cream sm:h-11 sm:w-11"
          >
            <Icon name={searchOpen ? 'close' : 'search'} />
          </button>
          <a href="/account" aria-label="My account" className="inline-flex h-9 w-9 shrink-0 items-center justify-center text-ink hover:bg-cream sm:h-11 sm:w-11">
            <Icon name="account" />
          </a>
          <button
            type="button"
            onClick={openCart}
            data-cart-trigger
            className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center text-ink hover:bg-cream sm:h-11 sm:w-auto sm:gap-2 sm:px-3 sm:text-[13px]"
            aria-label={`Open shopping bag with ${totalItems} ${totalItems === 1 ? 'item' : 'items'}`}
            aria-expanded={isCartOpen}
            aria-controls="cart-dialog"
          >
            <Icon name="bag" />
            <span className="hidden sm:inline">Bag</span>
            <span className="absolute -right-0.5 -top-0.5 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-ink px-1 text-[9px] leading-none text-white sm:static sm:min-w-5 sm:rounded-none sm:bg-transparent sm:px-0 sm:text-[11px] sm:text-ink">{totalItems}</span>
          </button>
        </div>
      </div>

      <div id="mobile-shop-menu" aria-hidden={!menuOpen} inert={!menuOpen} className={`overflow-hidden border-t border-border bg-white transition-[max-height] duration-300 lg:hidden ${menuOpen ? 'max-h-[220px]' : 'max-h-0 border-t-0'}`}>
        <nav aria-label="Mobile navigation" className="flex flex-col px-5 py-2">
          {MOBILE_NAV_LINKS.map((link) => <a key={link.href} href={link.href} onClick={(event) => { setMenuOpen(false); if (link.href === '/') goHome(event) }} className={`inline-flex min-h-12 w-full items-center border-b border-[#eee9e2] text-sm text-ink ${link.href === '/workshops' ? 'font-medium underline decoration-gold underline-offset-4' : ''}`}>{link.label}</a>)}
        </nav>
      </div>

      {searchOpen && (
        <div id="store-search-panel" className="absolute inset-x-0 top-full z-50 border-b border-border bg-white px-4 py-5 shadow-[0_16px_28px_-24px_rgba(32,29,26,0.35)] sm:px-8">
          <div className="mx-auto max-w-3xl">
            <form role="search" onSubmit={submitSearch} className="flex items-center border-b border-ink focus-within:border-muted">
              <Icon name="search" />
              <label htmlFor="store-search" className="sr-only">Search the collection</label>
              <input
                ref={searchInputRef}
                id="store-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search candles, bouquets and more"
                className="min-h-12 min-w-0 flex-1 border-0 bg-transparent px-3 text-base text-ink outline-none placeholder:text-muted"
              />
              <button type="submit" className="min-h-11 px-3 text-xs font-medium uppercase tracking-[0.1em] text-ink hover:text-muted">Search</button>
            </form>
            {normalizedSearch ? (
              <div className="pt-4" aria-live="polite">
                {(status === 'loading' || (mode !== 'preview' && searchStatus === 'loading')) && <LoadingSkeleton kind="search" label="Loading search results" />}
                {(status === 'unavailable' || (mode !== 'preview' && searchStatus === 'unavailable')) && <p className="m-0 py-3 text-sm text-muted" role="status">Search is temporarily unavailable. Try again later.</p>}
                {status === 'ready' && (mode === 'preview' || searchStatus === 'ready') && results.length === 0 && <p className="m-0 py-3 text-sm text-muted">No products found. Try a broader search.</p>}
                {(mode === 'preview' || searchStatus === 'ready') && results.map((product) => (
                  <a key={product.id} href={productPagePath(product.handle)} className="flex min-h-[68px] w-full items-center gap-4 border-b border-[#eee9e2] py-2 text-left hover:bg-cream">
                    <span className="h-12 w-12 shrink-0 overflow-hidden bg-cream">
                      {product.image?.url && <img src={product.image.url} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-serif text-base text-ink">{product.title}</span>
                      <span className="block text-xs capitalize text-muted">{product.category?.replace('-', ' ') ?? 'Collection'}</span>
                    </span>
                    <span className="text-xs text-ink underline underline-offset-4">View</span>
                  </a>
                ))}
              </div>
            ) : (
              <p className="m-0 pt-4 text-xs text-muted">Search the full collection by product name or category.</p>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
