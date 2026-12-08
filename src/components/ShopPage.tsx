import { useState, useMemo, useEffect } from 'react'
import type { ProductCategory } from '../data'
import { useCart } from '../context/cartContextDef'
import type { StoreProduct } from '../types/commerce'
import { storefrontApi } from '../services/storefrontApi'
import { parseShopSearchHash, shopCategoryHash, shopSearchHash, type ShopCategory } from './productGallery'
import ProductTile from './ProductTile'

type SortOption = 'featured' | 'price-asc' | 'price-desc'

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

  const filteredProducts = useMemo(() => {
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

  const categoryCount = (selected: ShopCategory) => mode !== 'preview' ? (counts?.[selected] ?? '—') : selected === CATEGORY_ALL
    ? products.length
    : products.filter((product) => product.category === selected).length

  return (
    <div className="min-h-screen bg-white">
      {/* Top Banner / Breadcrumb */}
      <div className="border-b border-border bg-white px-4 py-2 sm:px-6 lg:px-10">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 text-xs">
          <button
            type="button"
            onClick={onNavigateHome}
            className="inline-flex min-h-11 items-center gap-2 text-[11px] uppercase tracking-[0.09em] text-ink hover:text-muted"
          >
            &larr; Return to Home
          </button>
          <div aria-label="Breadcrumb" className="text-[11px] uppercase tracking-[0.09em] text-muted">
            <button
              type="button"
              onClick={onNavigateHome}
              className="min-h-8 text-muted underline underline-offset-4 hover:text-ink"
            >
              Home
            </button>
            <span className="mx-2">/</span>
            <span className="text-ink font-medium">{isGiftingPage ? 'Gifting' : 'Shop'}</span>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1440px] px-3 py-6 sm:px-4 sm:py-8 lg:px-6">
        {/* Header */}
        <h1 className="m-0 mb-4 font-serif text-3xl font-semibold leading-[1.04] text-ink sm:text-4xl">
          {isGiftingPage ? homepageContent?.gifting.title ?? 'Thoughtful Gifts & Keepsakes' : 'Shop'}
        </h1>

        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault()
            const searchHref = shopSearchHash(category, searchDraft)
            window.location.assign(isGiftingPage ? `/${searchHref}` : searchHref)
          }}
          className="mb-7 flex max-w-xl items-center border-b border-ink/40 focus-within:border-ink"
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
          <button type="submit" className="min-h-11 shrink-0 px-4 text-xs font-medium uppercase tracking-[0.1em] text-ink hover:text-gold">
            Search
          </button>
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

        {/* Controls: Category Filter Tabs and the product count / sorting bar */}
        <div className="mb-4">
          {/* Category Tabs */}
          <div className="flex w-full items-center gap-5 overflow-x-auto no-scrollbar pb-1 sm:gap-6">
            {categoryTabs.map((tab) => {
              const isActive = category === tab.id
              return (
                <a
                  key={tab.id}
                  href={isGiftingPage ? `/${tab.href}` : tab.href}
                  onClick={() => { if (!isGiftingPage) setPage(0) }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b px-0 text-xs font-medium uppercase tracking-[0.08em] no-underline transition-colors ${
                    isActive
                      ? 'border-b border-ink text-ink'
                      : 'border-b border-transparent text-muted hover:border-border hover:text-ink'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className="text-[11px] tabular-nums text-muted"
                  >
                    {status === 'loading' && products.length === 0 ? '—' : categoryCount(tab.id)}
                  </span>
                </a>
              )
            })}
          </div>

          <div className="mt-2 flex items-center justify-between gap-4">
            <p className="m-0 min-w-0 text-[13px] text-muted sm:text-sm">
              {status === 'loading' && filteredProducts.length === 0 ? '—' : filteredProducts.length} products
            </p>
            <div className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted sm:gap-2 sm:text-sm">
              <label htmlFor="shop-sort" className="shrink-0">Sort by:</label>
              <span className="relative min-w-0">
                <select
                  id="shop-sort"
                  value={sortBy}
                  onChange={(e) => { setPage(0); setSortBy(e.target.value as SortOption) }}
                  className="min-h-11 w-full min-w-0 appearance-none border-0 bg-transparent py-2 pl-1 pr-6 font-medium text-ink focus:outline-2 focus:outline-offset-2 focus:outline-ink sm:pr-7"
                >
                  <option value="featured">Featured</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                </select>
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="pointer-events-none absolute right-0 top-1/2 h-4 w-4 -translate-y-1/2 text-ink">
                  <path d="m4 7 6 6 6-6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </div>
          </div>
        </div>

        {/* Keep counts and product tiles from flashing empty while the live catalogue loads. */}
        {status === 'loading' ? (
          <div role="status" aria-label="Loading the atelier collection" className="grid grid-cols-2 items-start gap-x-2 gap-y-5 sm:grid-cols-3 sm:gap-x-3">
            <span className="sr-only">Loading the atelier collection</span>
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="min-w-0">
                <div className="aspect-[4/5] bg-[#f2efea]" />
                <div className="mt-2 h-4 w-16 bg-[#f2efea]" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-2 gap-y-5 sm:grid-cols-3 sm:gap-x-3 lg:grid-cols-3">
            {filteredProducts.map((product) => (
              <ProductTile key={product.id} product={product} sizes="(max-width: 640px) 50vw, 33vw" />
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
            {searchQuery ? `No products match “${searchQuery}”. Try another search.` : 'No creations in this collection yet.'}
          </p>
        )}
        {mode !== 'preview' && status === 'ready' && (page > 0 || hasNextPage) && <nav aria-label="Product pages" className="mt-10 flex justify-center gap-4">
          <button type="button" disabled={page === 0} onClick={() => { setPage((value) => value - 1); const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; window.scrollTo({ top: 0, behavior }) }} className="min-h-11 border border-ink px-5 disabled:opacity-40">Previous</button>
          <span className="self-center text-sm">Page {page + 1}{!searchQuery && counts ? ` of ${Math.max(1, Math.ceil((counts[category] ?? 0) / 16))}` : ''}</span>
          <button type="button" disabled={!hasNextPage} onClick={() => { setPage((value) => value + 1); const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; window.scrollTo({ top: 0, behavior }) }} className="min-h-11 border border-ink px-5 disabled:opacity-40">Next</button>
        </nav>}

        {/* Point the general shop toward gift products once; omit this return link on the gifting catalog. */}
        {!isGiftingPage && <div className="mx-auto mt-16 max-w-3xl border-t border-border bg-[#f7f5f1] px-5 py-9 text-center sm:px-8">
          <span className="text-[11px] tracking-[0.2em] uppercase text-gold font-medium block mb-1">
            Bespoke Orders
          </span>
          <h2 className="font-serif text-2xl md:text-3xl font-semibold text-ink m-0 mb-3">
            Looking for Custom Quantities or Wedding Favors?
          </h2>
          <p className="text-xs md:text-sm text-muted font-light max-w-lg mx-auto leading-relaxed mb-6">
            We curate personalized wax seals, custom fragrance notes, and tailored hat box arrangements for celebrations, hampers, and events.
          </p>
          <div className="flex justify-center gap-4 flex-wrap">
            <a
              href="/gifting"
              className="px-6 py-3 bg-ink text-cream text-xs tracking-[0.12em] uppercase font-medium transition-colors duration-300 hover:bg-gold"
            >
              Browse gifts &rarr;
            </a>
            <button
              type="button"
              onClick={onNavigateHome}
              className="px-6 py-3 border border-ink text-ink text-xs tracking-[0.12em] uppercase font-medium transition-colors duration-300 hover:bg-ink hover:text-cream cursor-pointer"
            >
              Return to Atelier
            </button>
          </div>
        </div>}
      </div>
    </div>
  )
}
