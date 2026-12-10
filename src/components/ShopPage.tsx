import { useState, useMemo, useEffect } from 'react'
import type { ProductCategory } from '../data'
import { useCart } from '../context/cartContextDef'
import type { StoreProduct } from '../types/commerce'
import { storefrontApi } from '../services/storefrontApi'
import { parseShopSearchHash, shopCategoryHash, shopSearchHash, type ShopCategory } from './productGallery'
import ProductTile from './ProductTile'
import Button from './ui/Button'

type SortOption = 'featured' | 'price-asc' | 'price-desc'
type AvailabilityFilter = 'all' | 'in-stock'
type PriceFilter = 'any' | 'under-1500' | '1500-3000' | 'over-3000'

const PRICE_FILTERS: Record<PriceFilter, { label: string; test: (amount: number) => boolean }> = {
  any: { label: 'Price', test: () => true },
  'under-1500': { label: 'Under ₹1,500', test: (amount) => amount < 1500 },
  '1500-3000': { label: '₹1,500 – ₹3,000', test: (amount) => amount >= 1500 && amount <= 3000 },
  'over-3000': { label: 'Over ₹3,000', test: (amount) => amount > 3000 },
}

const CATEGORY_ALL = 'all' as const
const CATEGORY_COPY: Record<ProductCategory, { label: string }> = {
  candles: { label: 'Artisanal Candles' },
  bouquets: { label: 'Floral Bouquets' },
  diffusers: { label: 'Fragrance Diffusers' },
  'home-decor': { label: 'Home Décor' },
}

const categoryTabs: { id: ShopCategory; label: string; href: string }[] = [
  { id: 'all', label: 'All Creations', href: shopCategoryHash('all') },
  ...(['candles', 'bouquets', 'diffusers', 'home-decor'] as const).map((id) => ({
    id,
    label: CATEGORY_COPY[id].label,
    href: shopCategoryHash(id),
  })),
]

interface ShopPageProps {
  category: ShopCategory
  isGiftingPage?: boolean
  onNavigateHome: () => void
}

export default function ShopPage({
  category,
  isGiftingPage = false,
  onNavigateHome,
}: ShopPageProps) {
  const [sortBy, setSortBy] = useState<SortOption>('featured')
  const [availability, setAvailability] = useState<AvailabilityFilter>('all')
  const [priceFilter, setPriceFilter] = useState<PriceFilter>('any')
  const searchQuery = parseShopSearchHash(window.location.hash)
  const [searchDraft, setSearchDraft] = useState(searchQuery)
  const { products: contextProducts, status: contextStatus, mode, homepageContent } = useCart()
  const [page, setPage] = useState(0)
  const [shopProducts, setShopProducts] = useState<StoreProduct[]>([])
  const [counts, setCounts] = useState<Record<string, number> | null>(null)
  const [hasNextPage, setHasNextPage] = useState(false)
  const [shopStatus, setShopStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  useEffect(() => setSearchDraft(searchQuery), [searchQuery])
  useEffect(() => {
    if (contextStatus !== 'ready' || mode === 'preview') return
    let active = true
    setShopStatus('loading')
    void storefrontApi.getShopPage({ category, search: searchQuery, sort: sortBy, page }).then((result) => {
      if (!active) return
      setShopProducts(result.products); setCounts(result.counts); setHasNextPage(result.hasNextPage); setShopStatus('ready')
    }).catch(() => { if (active) setShopStatus('unavailable') })
    return () => { active = false }
  }, [category, searchQuery, sortBy, page, contextStatus, mode])
  const products = mode === 'preview' ? contextProducts : shopProducts
  const status = contextStatus !== 'ready' ? contextStatus : mode === 'preview' ? 'ready' : shopStatus

  const categoryProducts = useMemo(() => {
    if (mode !== 'preview') return products
    const normalizedQuery = searchQuery.toLocaleLowerCase()
    const list = products.filter((product) => {
      const matchesCategory = category === CATEGORY_ALL || product.category === category
      if (!matchesCategory) return false
      if (!normalizedQuery) return true
      const searchableText = [product.title, product.subtitle, product.description, product.vendor, product.category]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase()
      return searchableText.includes(normalizedQuery)
    })

    if (sortBy === 'price-asc') {
      return [...list].sort(
        (a, b) => Number(a.priceRange.min.amount) - Number(b.priceRange.min.amount),
      )
    }
    if (sortBy === 'price-desc') {
      return [...list].sort(
        (a, b) => Number(b.priceRange.min.amount) - Number(a.priceRange.min.amount),
      )
    }
    return list
  }, [category, products, searchQuery, sortBy, mode])

  // Availability and price narrow the products already on screen.
  const filteredProducts = useMemo(() => categoryProducts.filter((product) => (
    (availability === 'all' || product.availableForSale)
    && PRICE_FILTERS[priceFilter].test(Number(product.priceRange.min.amount))
  )), [categoryProducts, availability, priceFilter])
  const title = isGiftingPage ? homepageContent?.gifting.title ?? 'Thoughtful Gifts & Keepsakes' : category === CATEGORY_ALL ? 'Shop' : CATEGORY_COPY[category].label

  const categoryCount = (selected: ShopCategory) => mode !== 'preview' ? (counts?.[selected] ?? '—') : selected === CATEGORY_ALL
    ? products.length
    : products.filter((product) => product.category === selected).length

  const selectClass = 'min-h-11 appearance-none border-0 bg-transparent py-2 pl-1 pr-6 font-serif text-lg text-ink focus:outline-2 focus:outline-offset-2 focus:outline-ink'
  const chevron = <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="pointer-events-none absolute right-0 top-1/2 h-4 w-4 -translate-y-1/2 text-ink"><path d="m4 7 6 6 6-6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>

  return (
    <div className="min-h-screen bg-cream">
      <div className="mx-auto max-w-[1440px] px-4 pb-14 pt-4 sm:px-8">
        <nav aria-label="Breadcrumb" className="flex min-h-11 items-center gap-2 text-xs uppercase tracking-[0.12em] text-muted">
          <button type="button" onClick={onNavigateHome} className="min-h-8 text-muted underline underline-offset-4 hover:text-ink">Home</button>
          <span aria-hidden="true">/</span>
          <span className="font-medium text-ink">{isGiftingPage ? 'Gifting' : 'Shop'}</span>
        </nav>

        <header className="mt-4">
          <p className="m-0 mb-2 text-xs font-medium uppercase tracking-[0.3em] text-ink/80">Mausam Artwork</p>
          <h1 className="m-0 font-serif text-[clamp(2.4rem,5vw,4rem)] font-medium leading-[1.02] text-ink">{title}</h1>
        </header>

        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault()
            const searchHref = shopSearchHash(category, searchDraft)
            window.location.assign(isGiftingPage ? `/${searchHref}` : searchHref)
          }}
          className="mb-6 mt-6 flex max-w-xl items-center border-b border-ink/40 focus-within:border-ink"
        >
          <label htmlFor="shop-search" className="sr-only">Search products</label>
          <input
            id="shop-search"
            type="search"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            placeholder="Search candles, bouquets and more"
            className="min-h-12 min-w-0 flex-1 border-0 bg-transparent px-2 text-sm text-ink outline-none placeholder:text-muted"
          />
          <button type="submit" className="min-h-11 shrink-0 px-4 text-xs font-medium uppercase tracking-[0.1em] text-ink hover:text-maroon">Search</button>
          {searchQuery && (
            <button
              type="button"
              onClick={() => { window.location.assign(isGiftingPage ? `/${shopCategoryHash(category)}` : shopCategoryHash(category)) }}
              className="min-h-11 shrink-0 px-3 text-xs text-muted underline underline-offset-4 hover:text-ink"
            >
              Clear
            </button>
          )}
        </form>

        <div className="flex w-full items-center gap-6 overflow-x-auto no-scrollbar pb-1">
          {categoryTabs.map((tab) => {
            const isActive = category === tab.id
            return (
              <a
                key={tab.id}
                href={isGiftingPage ? `/${tab.href}` : tab.href}
                onClick={() => { if (!isGiftingPage) setPage(0) }}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-0 font-serif text-lg no-underline transition-colors ${isActive ? 'border-maroon text-ink' : 'border-transparent text-ink/70 hover:text-ink'}`}
              >
                <span>{tab.label}</span>
                <span className="text-xs tabular-nums text-muted">{status === 'loading' && products.length === 0 ? '—' : categoryCount(tab.id)}</span>
              </a>
            )
          })}
        </div>

        <div className="mb-6 mt-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-1 border-y border-border py-1">
          <div className="flex flex-wrap items-center gap-x-5">
            <span className="font-serif text-lg text-ink">Filter:</span>
            <span className="relative">
              <label htmlFor="shop-availability" className="sr-only">Availability</label>
              <select id="shop-availability" value={availability} onChange={(event) => setAvailability(event.target.value as AvailabilityFilter)} className={selectClass}>
                <option value="all">Availability</option>
                <option value="in-stock">In stock</option>
              </select>
              {chevron}
            </span>
            <span className="relative">
              <label htmlFor="shop-price" className="sr-only">Price</label>
              <select id="shop-price" value={priceFilter} onChange={(event) => setPriceFilter(event.target.value as PriceFilter)} className={selectClass}>
                {(Object.keys(PRICE_FILTERS) as PriceFilter[]).map((key) => <option key={key} value={key}>{PRICE_FILTERS[key].label}</option>)}
              </select>
              {chevron}
            </span>
          </div>
          <div className="flex items-center gap-x-5">
            <label htmlFor="shop-sort" className="font-serif text-lg text-ink">Sort by:</label>
            <span className="relative">
              <select id="shop-sort" value={sortBy} onChange={(e) => { setPage(0); setSortBy(e.target.value as SortOption) }} className={selectClass}>
                <option value="featured">Featured</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
              </select>
              {chevron}
            </span>
            <span className="font-serif text-lg text-ink" aria-live="polite">{status === 'loading' && filteredProducts.length === 0 ? '—' : filteredProducts.length} products</span>
          </div>
        </div>

        {/* Keep counts and product tiles from flashing empty while the live catalogue loads. */}
        {status === 'loading' ? (
          <div role="status" aria-label="Loading the atelier collection" className="grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            <span className="sr-only">Loading the atelier collection</span>
            {Array.from({ length: 10 }, (_, index) => (
              <div key={index} className="min-w-0">
                <div className="aspect-[4/5] bg-beige" />
                <div className="mt-3 h-5 w-2/3 bg-beige" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filteredProducts.map((product) => (
              <ProductTile key={product.id} product={product} rounded={false} showCart={false}sizes="(max-width: 640px) 50vw, (max-width: 1280px) 25vw, 20vw" />
            ))}
          </div>
        )}

        {status === 'unavailable' && (
          <p className="py-12 text-center text-sm text-muted" role="alert">
            The live collection is temporarily unavailable. Please refresh to try again.
          </p>
        )}
        {status === 'ready' && filteredProducts.length === 0 && (
          <p className="py-12 text-center text-sm text-muted">
            {searchQuery ? `No products match “${searchQuery}”. Try another search.` : availability !== 'all' || priceFilter !== 'any' ? 'No products match these filters.' : 'No creations in this collection yet.'}
          </p>
        )}
        {mode !== 'preview' && status === 'ready' && (page > 0 || hasNextPage) && <nav aria-label="Product pages" className="mt-10 flex items-center justify-center gap-4">
          <button type="button" disabled={page === 0} onClick={() => { setPage((value) => value - 1); const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; window.scrollTo({ top: 0, behavior }) }} className="min-h-11 rounded-full border border-ink px-6 text-sm disabled:opacity-40">Previous</button>
          <span className="text-sm">Page {page + 1}{!searchQuery && counts ? ` of ${Math.max(1, Math.ceil((counts[category] ?? 0) / 16))}` : ''}</span>
          <button type="button" disabled={!hasNextPage} onClick={() => { setPage((value) => value + 1); const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; window.scrollTo({ top: 0, behavior }) }} className="min-h-11 rounded-full border border-ink px-6 text-sm disabled:opacity-40">Next</button>
        </nav>}

        {/* Point the general shop toward gift products once; omit this return link on the gifting catalog. */}
        {!isGiftingPage && <div className="mx-auto mt-16 max-w-3xl rounded-2xl bg-surface px-5 py-10 text-center sm:px-8">
          <h2 className="m-0 mb-3 font-serif text-3xl font-medium text-ink">Looking for Custom Quantities or Wedding Favors?</h2>
          <p className="mx-auto mb-6 mt-0 max-w-lg text-sm leading-6 text-muted">
            We curate personalized wax seals, custom fragrance notes, and tailored hat box arrangements for celebrations, hampers, and events.
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            <Button href="/gifting" variant="pill">Browse gifts <span aria-hidden="true">→</span></Button>
            <Button variant="outline" onClick={onNavigateHome}>Return to Atelier</Button>
          </div>
        </div>}
      </div>
    </div>
  )
}
