import type { StorefrontCart } from '../types/commerce'

export interface CartReadOperation {
  action: 'read'
  cartId?: string
}

export interface CartRestoreResult {
  cart: StorefrontCart | null
  error: unknown | null
}

export async function restoreServerCart(
  mutate: (operation: CartReadOperation) => Promise<StorefrontCart>,
  storedCartId: string | null,
): Promise<CartRestoreResult> {
  try {
    const cart = await mutate({ action: 'read', ...(storedCartId ? { cartId: storedCartId } : {}) })
    return { cart, error: null }
  } catch (error) {
    return { cart: null, error }
  }
}
