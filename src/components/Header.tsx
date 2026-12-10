import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { useCart } from '../context/cartContextDef'
import { productPagePath, shopSearchHash } from './productGallery'
import { storefrontApi } from '../services/storefrontApi'
import type { StoreProduct } from '../types/commerce'
import LoadingSkeleton from './LoadingSkeleton'
import { Icon } from './ui/icons'

const DRAWER_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/#shop', label: 'Shop all' },
  { href: '/#shop/candles', label: 'Candles' },
  { href: '/#shop/bouquets', label: 'Bouquets' },
  { href: '/#shop/diffusers', label: 'Diffusers' },
  { href: '/#shop/home-decor', label: 'Home décor' },
  { href: '/gifting', label: 'Gifting' },
  { href: '/workshops', label: 'Book a workshop' },
  { href: '/account', label: 'My account' },
]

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

  const iconButton = 'inline-flex h-11 w-11 shrink-0 items-center justify-center text-ink transition-colors hover:text-maroon'
  return (
    <header className="sticky top-0 z-40 bg-cream text-ink">
      <div className="relative mx-auto grid h-[72px] max-w-[1440px] grid-cols-[1fr_auto_1fr] items-center px-3 sm:h-[80px] sm:px-8">
        <div className="flex items-center">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => { setMenuOpen((value) => !value); setSearchOpen(false) }}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="site-menu"
            className={iconButton}
          >
            <Icon name={menuOpen ? 'close' : 'menu'} className="h-7 w-7" />
          </button>
        </div>

        <a href="/" onClick={goHome} aria-label="Mausam Artwork home" className="flex flex-col items-center text-ink no-underline hover:text-ink">
          <span className="font-serif text-[26px] font-medium leading-none tracking-[0.28em] sm:text-[34px]">MAUSAM</span>
          <span className="mt-1.5 flex items-center gap-2 text-[9px] font-medium uppercase leading-none tracking-[0.42em] text-gold sm:text-[10px]">
            <span aria-hidden="true" className="h-px w-5 bg-gold/70" />ARTWORK<span aria-hidden="true" className="h-px w-5 bg-gold/70" />
          </span>
        </a>

        <div className="flex items-center justify-end">
          <button
            ref={searchButtonRef}
            type="button"
            onClick={() => { setSearchOpen((value) => !value); setMenuOpen(false) }}
            aria-label={searchOpen ? 'Close search' : 'Search products'}
            aria-expanded={searchOpen}
            aria-controls="store-search-panel"
            className={iconButton}
          >
            <Icon name={searchOpen ? 'close' : 'search'} className="h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={openCart}
            data-cart-trigger
            className={`relative ${iconButton}`}
            aria-label={`Open shopping bag with ${totalItems} ${totalItems === 1 ? 'item' : 'items'}`}
            aria-expanded={isCartOpen}
            aria-controls="cart-dialog"
          >
            <Icon name="bag" className="h-6 w-6" />
            <span key={totalItems} className={`absolute right-0 top-1 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-maroon px-1 text-[10px] leading-none text-white ${totalItems > 0 ? 'animate-pop' : ''}`}>{totalItems}</span>
          </button>
        </div>
      </div>

      <div id="site-menu" aria-hidden={!menuOpen} inert={!menuOpen} className={`overflow-hidden bg-cream transition-[max-height] duration-300 ${menuOpen ? 'max-h-[560px] border-t border-border' : 'max-h-0'}`}>
        <nav aria-label="Main navigation" className="mx-auto grid max-w-[1440px] px-5 py-3 sm:grid-cols-2 sm:gap-x-12 sm:px-8 lg:grid-cols-3">
          {DRAWER_LINKS.map((link, index) => (
            <a key={link.href} style={menuOpen ? { '--rise-delay': `${index * 40}ms` } as React.CSSProperties : undefined} href={link.href} onClick={(event) => { setMenuOpen(false); if (link.href === '/') goHome(event) }} className={`inline-flex min-h-12 w-full items-center border-b border-border font-serif text-xl text-ink transition-[padding,color] duration-200 hover:pl-2 hover:text-maroon ${menuOpen ? 'animate-rise' : ''}`}>{link.label}</a>
          ))}
        </nav>
      </div>

      {searchOpen && (
        <div id="store-search-panel" className="absolute inset-x-0 top-full z-50 border-b border-border bg-cream px-4 py-5 shadow-[0_16px_28px_-24px_rgba(58,31,23,0.35)] sm:px-8">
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
                  <a key={product.id} href={productPagePath(product.handle)} className="flex min-h-[68px] w-full items-center gap-4 border-b border-border py-2 text-left hover:bg-cream">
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
