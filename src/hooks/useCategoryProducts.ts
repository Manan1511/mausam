import { useEffect, useState } from 'react'
import { useCart } from '../context/cartContextDef'
import { storefrontApi } from '../services/storefrontApi'
import type { StoreProduct, StoreProductCategory } from '../types/commerce'

type State = { status: 'loading' | 'ready' | 'unavailable'; products: StoreProduct[] }

const cache = new Map<string, StoreProduct[]>()

/**
 * The first few products of a category. Preview mode reads the bundled catalogue;
 * live mode asks the shop endpoint once per category and remembers the answer.
 */
export function useCategoryProducts(category: StoreProductCategory, limit: number, excludeHandle?: string): State {
  const { mode, products } = useCart()
  const [remote, setRemote] = useState<{ category: string; status: 'ready' | 'unavailable'; products: StoreProduct[] } | null>(null)

  useEffect(() => {
    if (mode === 'preview' || cache.has(category)) return
    let active = true
    void storefrontApi.getShopPage({ category, search: '', sort: 'featured', page: 0 })
      .then((result) => { cache.set(category, result.products); if (active) setRemote({ category, status: 'ready', products: result.products }) })
      .catch(() => { if (active) setRemote({ category, status: 'unavailable', products: [] }) })
    return () => { active = false }
  }, [category, mode])

  let source: StoreProduct[] | undefined
  if (mode === 'preview') source = products.filter((product) => product.category === category)
  else source = cache.get(category) ?? (remote?.category === category && remote.status === 'ready' ? remote.products : undefined)

  if (source) return { status: 'ready', products: source.filter((product) => product.handle !== excludeHandle).slice(0, limit) }
  if (remote?.category === category && remote.status === 'unavailable') return { status: 'unavailable', products: [] }
  return { status: 'loading', products: [] }
}
