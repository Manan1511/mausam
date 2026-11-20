import { useCallback, useEffect, useRef, useState } from 'react'
import { useCart } from '../context/cartContextDef'
import type { StoreProduct } from '../types/commerce'

export function useProductVariant(product: StoreProduct) {
  const [variantId, setVariantId] = useState(
    product.variants.length === 1 ? product.variants[0].id : '',
  )
  const [addFeedback, setAddFeedback] = useState<'added' | 'error' | null>(null)
  const feedbackTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { addItem, status, isCartMutating, items, updateQuantity, removeItem } = useCart()
  const variant = product.variants.find((item) => item.id === variantId)
  const cartItem = variantId ? items.find((item) => item.variantId === variantId) ?? null : null
  const maximumQuantity = Math.min(99, Math.max(cartItem?.quantity ?? 0, variant?.availableQuantity ?? 99))
  const canAdd = Boolean(
    status === 'ready' &&
    !isCartMutating &&
    product.availableForSale &&
    variant?.availableForSale,
  )

  useEffect(() => () => {
    if (feedbackTimeout.current) clearTimeout(feedbackTimeout.current)
  }, [])

  const addToBag = useCallback(async () => {
    if (!variant || !canAdd) return false
    if (feedbackTimeout.current) clearTimeout(feedbackTimeout.current)

    const added = await addItem(product, variant.id)
    setAddFeedback(added ? 'added' : 'error')
    feedbackTimeout.current = setTimeout(() => setAddFeedback(null), 2400)
    return added
  }, [addItem, canAdd, product, variant])

  const increaseQuantity = useCallback(async () => {
    if (!cartItem || isCartMutating || cartItem.quantity >= maximumQuantity) return
    await updateQuantity(cartItem.id, cartItem.quantity + 1)
  }, [cartItem, isCartMutating, maximumQuantity, updateQuantity])

  const decreaseQuantity = useCallback(async () => {
    if (!cartItem || isCartMutating) return
    if (cartItem.quantity <= 1) {
      await removeItem(cartItem.id)
      return
    }
    await updateQuantity(cartItem.id, cartItem.quantity - 1)
  }, [cartItem, isCartMutating, removeItem, updateQuantity])

  return {
    variantId,
    setVariantId,
    variant,
    canAdd,
    addFeedback,
    addToBag,
    cartItem,
    maximumQuantity,
    isCartMutating,
    increaseQuantity,
    decreaseQuantity,
  }
}
