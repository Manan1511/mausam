import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  MAUSAM_CART_STORAGE_KEY,
  SERVER_CART_STORAGE_KEY,
  type CartItem,
  type CartContextType,
} from '../types/cart'
import type { HomepageContent, StoreProduct, StorefrontCart, StorefrontStatus } from '../types/commerce'
import { previewFeaturedProducts, previewProducts } from '../services/previewCatalog'
import { getCachedCatalog, storefrontApi } from '../services/storefrontApi'
import { restoreServerCart } from '../services/cartRestore'
import { formatMoney } from '../utils/cartUtils'
import { CartContext } from './cartContextDef'

function parseQuantity(value: unknown): number {
  const quantity = Number(value)
  return Number.isInteger(quantity) && quantity > 0 && quantity <= 99 ? quantity : 1
}

function readPreviewCart(): CartItem[] {
  try {
    const stored = localStorage.getItem(MAUSAM_CART_STORAGE_KEY)
    const value: unknown = stored ? JSON.parse(stored) : []
    if (!Array.isArray(value)) return []
    return value.flatMap((item: unknown) => {
      if (typeof item !== 'object' || item === null || !('id' in item) || !('name' in item)) return []
      const source = item as Record<string, unknown>
      const id = String(source.id).slice(0, 160)
      const variantId = typeof source.variantId === 'string' ? source.variantId.slice(0, 200) : `preview:legacy:${id}`
      const unitPrice = typeof source.unitPrice === 'object' && source.unitPrice !== null &&
        'amount' in source.unitPrice && 'currencyCode' in source.unitPrice
        ? { amount: String(source.unitPrice.amount).slice(0, 40), currencyCode: String(source.unitPrice.currencyCode).slice(0, 3) }
        : { amount: (Number(source.price) || 0).toFixed(2), currencyCode: 'INR' }
      const category = source.category === 'candles' || source.category === 'bouquets' ||
        source.category === 'diffusers' || source.category === 'home-decor' ? source.category : null
      return [{
        id: source.id === variantId ? id : variantId,
        variantId,
        name: String(source.name).slice(0, 180),
        variantTitle: typeof source.variantTitle === 'string' ? source.variantTitle.slice(0, 120) : 'Standard',
        category,
        unitPrice,
        image: typeof source.image === 'string' ? source.image.slice(0, 1000) : '',
        quantity: parseQuantity(source.quantity),
        subtitle: typeof source.subtitle === 'string' ? source.subtitle.slice(0, 240) : undefined,
      }]
    })
  } catch {
    return []
  }
}

function itemsFromServerCart(cart: StorefrontCart): CartItem[] {
  return cart.lines.map((line) => ({
    id: line.id,
    variantId: line.variantId,
    name: line.title,
    variantTitle: line.variantTitle,
    category: line.category,
    unitPrice: line.unitPrice,
    image: line.imageUrl ?? '',
    quantity: line.quantity,
  }))
}

function getStoredServerCartId(): string | null {
  try {
    return localStorage.getItem(SERVER_CART_STORAGE_KEY)
  } catch {
    return null
  }
}

function saveServerCartId(cartId: string | null): void {
  try {
    if (cartId) localStorage.setItem(SERVER_CART_STORAGE_KEY, cartId)
    else localStorage.removeItem(SERVER_CART_STORAGE_KEY)
  } catch {
    // The cookie-bound server cart remains usable for this tab.
  }
}

function clearPreviewCart(): void {
  try {
    localStorage.removeItem(MAUSAM_CART_STORAGE_KEY)
  } catch {
    // Storage unavailable.
  }
}

function pageError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<CartContextType['mode']>('preview')
  const [status, setStatus] = useState<CartContextType['status']>('loading')
  const [products, setProducts] = useState<StoreProduct[]>(getCachedCatalog)
  const [featuredProducts, setFeaturedProducts] = useState<StoreProduct[]>([])
  const [homepageContent, setHomepageContent] = useState<HomepageContent | null>(null)
  const [homepageStatus, setHomepageStatus] = useState<CartContextType['homepageStatus']>('loading')
  const [items, setItems] = useState<CartItem[]>([])
  const [serverCart, setServerCart] = useState<StorefrontCart | null>(null)
  const [isCartOpen, setIsCartOpen] = useState(false)
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false)
  const [isCartMutating, setIsCartMutating] = useState(false)
  const [cartError, setCartError] = useState<string | null>(null)
  const cartMutationInFlight = useRef(false)
  const featuredDeferred = useRef(typeof window !== 'undefined' && (
    window.location.hash.toLowerCase().startsWith('#shop') || window.location.pathname.replace(/\/$/, '') === '/gifting'
  ))

  useEffect(() => {
    let active = true
    const loadStorefront = async () => {
      try {
        const productPath = typeof window !== 'undefined' ? window.location.pathname.match(/^\/products\/([^/]+)\/?$/) : null
        let productHandle: string | undefined
        try { productHandle = productPath?.[1] ? decodeURIComponent(productPath[1]) : undefined } catch { productHandle = undefined }
        const isShop = typeof window !== 'undefined' && (
          window.location.hash.toLowerCase().startsWith('#shop') || window.location.pathname.replace(/\/$/, '') === '/gifting'
        )
        const catalogRequest = (isShop ? Promise.resolve([] as StoreProduct[]) : storefrontApi.getCatalog(productHandle, !productHandle)).then(
          (value) => ({ status: 'fulfilled' as const, value }),
          (reason: unknown) => ({ status: 'rejected' as const, reason }),
        )
        const storefrontStatus: StorefrontStatus = await storefrontApi.getStatus()
        if (!active) return
        setMode(storefrontStatus.mode)

        if (storefrontStatus.mode === 'preview') {
          setProducts(previewProducts)
          setFeaturedProducts(previewFeaturedProducts)
          setHomepageContent(null)
          setHomepageStatus('ready')
          setItems(readPreviewCart())
          setStatus('ready')
          return
        }

        clearPreviewCart()
        const homepageRequest = storefrontApi.getHomepageContent().then(
          (value) => ({ status: 'fulfilled' as const, value }),
          (reason: unknown) => ({ status: 'rejected' as const, reason }),
        )
        const catalogResult = await catalogRequest
        if (!active) return
        if (catalogResult.status === 'rejected') throw catalogResult.reason

        const liveProducts = catalogResult.value
        setProducts(liveProducts)
        const [homepageResult, cartRestore] = await Promise.all([
          homepageRequest,
          restoreServerCart(storefrontApi.mutateCart, getStoredServerCartId()),
        ])
        if (!active) return
        const content = homepageResult.status === 'fulfilled' ? homepageResult.value : null
        setHomepageContent(content)
        setHomepageStatus(homepageResult.status === 'fulfilled' ? 'ready' : 'unavailable')
        if (content) {
          const byId = new Map(liveProducts.map((product) => [product.id, product]))
          setFeaturedProducts(content.featuredProductIds.flatMap((id) => {
            const product = byId.get(id)
            return product ? [product] : []
          }))
        } else {
          setFeaturedProducts([])
        }

        if (cartRestore.cart) {
          setServerCart(cartRestore.cart)
          saveServerCartId(cartRestore.cart.id)
          setItems(itemsFromServerCart(cartRestore.cart))
        } else {
          setServerCart(null)
          saveServerCartId(null)
          setItems([])
          setCartError(pageError(cartRestore.error, 'Your bag is temporarily unavailable.'))
        }
        setStatus('ready')
      } catch (error) {
        if (!active) return
        setFeaturedProducts([])
        setHomepageContent(null)
        setHomepageStatus('unavailable')
        setCartError(pageError(error, 'The storefront service is unavailable. Please try again shortly.'))
        setStatus('unavailable')
      }
    }

    void loadStorefront()
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (status !== 'ready' || mode === 'preview' || !featuredDeferred.current) return
    let active = true
    const loadFeaturedOnHome = () => {
      if (!featuredDeferred.current || window.location.pathname !== '/' || window.location.hash.toLowerCase().startsWith('#shop')) return
      featuredDeferred.current = false
      void storefrontApi.getCatalog(undefined, true).then((featured) => {
        if (!active) return
        const byId = new Map(featured.map((product) => [product.id, product]))
        setProducts(featured)
        setFeaturedProducts((homepageContent?.featuredProductIds ?? []).flatMap((id) => {
          const product = byId.get(id)
          return product ? [product] : []
        }))
      }).catch(() => { if (active) setHomepageStatus('unavailable') })
    }
    window.addEventListener('hashchange', loadFeaturedOnHome)
    loadFeaturedOnHome()
    return () => { active = false; window.removeEventListener('hashchange', loadFeaturedOnHome) }
  }, [status, mode, homepageContent])

  useEffect(() => {
    if (mode !== 'preview' || status !== 'ready') return
    try {
      localStorage.setItem(MAUSAM_CART_STORAGE_KEY, JSON.stringify(items))
    } catch {
      // Storage unavailable or quota exceeded.
    }
  }, [items, mode, status])

  useEffect(() => {
    const modalOpen = isCartOpen || isCheckoutOpen
    if (!modalOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [isCartOpen, isCheckoutOpen])

  const openCart = useCallback(() => setIsCartOpen(true), [])
  const closeCart = useCallback(() => setIsCartOpen(false), [])
  const openCheckout = useCallback(() => {
    setCartError(null)
    setIsCartOpen(false)
    setIsCheckoutOpen(true)
  }, [])
  const closeCheckout = useCallback(() => setIsCheckoutOpen(false), [])

  const applyServerOperation = useCallback(async (operation: Parameters<typeof storefrontApi.mutateCart>[0]) => {
    if (cartMutationInFlight.current) return null
    cartMutationInFlight.current = true
    setIsCartMutating(true)
    setCartError(null)
    try {
      const cart = await storefrontApi.mutateCart(operation)
      setServerCart(cart)
      setItems(itemsFromServerCart(cart))
      saveServerCartId(cart.id)
      return cart
    } catch (error) {
      setCartError(pageError(error, 'We could not update your bag. Please try again.'))
      return null
    } finally {
      cartMutationInFlight.current = false
      setIsCartMutating(false)
    }
  }, [])

  const addItem = useCallback(async (product: StoreProduct, variantId: string, quantity = 1) => {
    if (status !== 'ready') return false
    const variant = product.variants.find((candidate) => candidate.id === variantId)
    if (!variant?.availableForSale || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) return false

    if (mode === 'preview') {
      setItems((previous) => {
        const existing = previous.find((item) => item.variantId === variantId)
        if (existing) {
          return previous.map((item) => item.variantId === variantId
            ? { ...item, quantity: Math.min(99, item.quantity + quantity) }
            : item)
        }
        return [...previous, {
          id: variantId,
          variantId,
          name: product.title,
          variantTitle: variant.title,
          category: product.category,
          unitPrice: variant.price,
          image: product.image?.url ?? '',
          quantity,
          subtitle: product.subtitle,
        }]
      })
      return true
    }

    const cart = await applyServerOperation({
      action: 'add',
      ...(serverCart?.id ? { cartId: serverCart.id } : {}),
      variantId,
      quantity,
    })
    return cart !== null
  }, [applyServerOperation, mode, serverCart, status])

  const removeItem = useCallback(async (id: string) => {
    if (mode === 'preview') {
      setItems((previous) => previous.filter((item) => item.id !== id))
      return
    }
    if (!serverCart) return
    await applyServerOperation({ action: 'remove', cartId: serverCart.id, lineId: id })
  }, [applyServerOperation, mode, serverCart])

  const updateQuantity = useCallback(async (id: string, quantity: number) => {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return
    if (mode === 'preview') {
      setItems((previous) => previous.map((item) => item.id === id ? { ...item, quantity } : item))
      return
    }
    if (!serverCart) return
    await applyServerOperation({ action: 'update', cartId: serverCart.id, lineId: id, quantity })
  }, [applyServerOperation, mode, serverCart])

  const checkout = useCallback(async () => {
    if (status !== 'ready' || isCartMutating || items.length === 0) return
    if (mode !== 'preview' && !serverCart?.id) {
      setCartError('Your bag is unavailable. Refresh and try again.')
      return
    }
    openCheckout()
  }, [isCartMutating, items.length, mode, openCheckout, serverCart?.id, status])

  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0)
  const previewSubtotalPaise = items.reduce((sum, item) => sum + Math.round(Number(item.unitPrice.amount) * 100) * item.quantity, 0)
  const subtotalAmount = mode !== 'preview' && serverCart
    ? serverCart.subtotal.amount
    : `${Math.floor(previewSubtotalPaise / 100)}.${String(previewSubtotalPaise % 100).padStart(2, '0')}`
  const subtotalCurrencyCode = mode !== 'preview' && serverCart
    ? serverCart.subtotal.currencyCode
    : items[0]?.unitPrice.currencyCode ?? 'INR'
  const subtotalFormatted = formatMoney(subtotalAmount, subtotalCurrencyCode)

  const contextValue = useMemo<CartContextType>(() => ({
    mode,
    status,
    checkoutCartId: mode === 'preview' ? null : serverCart?.id ?? null,
    products,
    featuredProducts,
    homepageContent,
    homepageStatus,
    items,
    isCartOpen,
    isCheckoutOpen,
    isCartMutating,
    cartError,
    totalItems,
    subtotalAmount,
    subtotalCurrencyCode,
    subtotalFormatted,
    openCart,
    closeCart,
    openCheckout,
    closeCheckout,
    addItem,
    removeItem,
    updateQuantity,
    checkout,
  }), [
    mode, status, serverCart?.id, products, featuredProducts, homepageContent, homepageStatus,
    items, isCartOpen, isCheckoutOpen, isCartMutating, cartError, totalItems, subtotalAmount,
    subtotalCurrencyCode, subtotalFormatted, openCart, closeCart, openCheckout, closeCheckout,
    addItem, removeItem, updateQuantity, checkout,
  ])

  return <CartContext.Provider value={contextValue}>{children}</CartContext.Provider>
}
