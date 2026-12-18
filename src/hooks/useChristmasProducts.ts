import { useEffect, useState } from 'react'
import { useCart } from '../context/cartContextDef'
import { storefrontApi } from '../services/storefrontApi'
import type { StoreProduct } from '../types/commerce'

type State = { status: 'loading' | 'ready' | 'unavailable'; products: StoreProduct[] }

const KEYWORD = 'christmas'
const isChristmas = (product: StoreProduct) => `${product.title} ${product.subtitle} ${product.description}`.toLowerCase().includes(KEYWORD)

let cache: StoreProduct[] | null = null

/**
 * Products that mention "Christmas" in their title, subtitle or description. Preview mode reads the bundled catalogue;
 * live mode asks the shop endpoint once. To add a product to the collection, put "Christmas" in its subtitle in the admin.
 */
export function useChristmasProducts(): State {
  const { mode, products } = useCart()
  const [remote, setRemote] = useState<State | null>(null)

  useEffect(() => {
    if (mode === 'preview' || cache) return
    let active = true
    void storefrontApi.getShopPage({ category: 'all', search: KEYWORD, sort: 'featured', page: 0 })
      .then((result) => { cache = result.products.filter(isChristmas); if (active) setRemote({ status: 'ready', products: cache }) })
      .catch(() => { if (active) setRemote({ status: 'unavailable', products: [] }) })
    return () => { active = false }
  }, [mode])

  if (mode === 'preview') return { status: 'ready', products: products.filter(isChristmas) }
  if (cache) return { status: 'ready', products: cache }
  return remote ?? { status: 'loading', products: [] }
}
