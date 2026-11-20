import { useRef } from 'react'
import { useCart } from '../context/cartContextDef'
import { formatMoney } from '../utils/cartUtils'
import { COMPLIMENTARY_SHIPPING_LABEL } from '../types/cart'
import { useModalFocus } from '../hooks/useModalFocus'
import { BotanicalArtwork } from './BotanicalGraphics'

export default function CartDrawer() {
  const {
    items,
    isCartOpen,
    totalItems,
    subtotalFormatted,
    mode,
    status,
    isCartMutating,
    cartError,
    closeCart,
    checkout,
    removeItem,
    updateQuantity,
  } = useCart()
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useModalFocus<HTMLDivElement>({
    open: isCartOpen,
    onClose: closeCart,
    initialFocusRef: closeButtonRef,
    restoreFocusSelector: '[data-cart-trigger]',
  })

  return (
    <div
      ref={dialogRef}
      id="cart-dialog"
      tabIndex={-1}
      className={`fixed inset-0 z-50 overflow-hidden transition-[visibility] duration-300 ${
        isCartOpen ? 'visible pointer-events-auto' : 'invisible pointer-events-none'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-heading"
      aria-hidden={!isCartOpen}
      inert={!isCartOpen}
    >
      {/* Backdrop */}
      <div
        onClick={closeCart}
        className={`fixed inset-0 bg-ink/60 backdrop-blur-[3px] transition-opacity duration-300 ease-out ${
          isCartOpen ? 'opacity-100' : 'opacity-0'
        }`}
        aria-hidden="true"
      />

      <div className="fixed inset-y-0 right-0 flex max-w-full pl-0 sm:pl-10">
        <div
          className={`w-screen max-w-md bg-cream shadow-2xl flex flex-col justify-between border-l border-border transition-transform duration-300 ease-out transform ${
            isCartOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          {/* Drawer Header */}
          <div className="flex items-center justify-between gap-2 border-b border-border bg-cream p-4 sm:p-6">
            <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
                <h2 id="cart-heading" className="m-0 shrink-0 font-serif text-lg font-medium tracking-wide text-ink sm:text-2xl">
                Your Atelier Bag
              </h2>
              <span className="inline-flex shrink-0 items-center justify-center rounded-full border border-border bg-beige px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-ink sm:px-2 sm:text-[11px]">
                {totalItems} {totalItems === 1 ? 'item' : 'items'}
              </span>
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={closeCart}
              className="inline-flex min-h-11 min-w-11 items-center justify-center text-ink/60 transition-colors hover:bg-beige/60 hover:text-ink"
              aria-label="Close Bag"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Drawer Body */}
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
            {cartError && (
              <p role="alert" className="text-xs text-red-700 text-center m-0">{cartError}</p>
            )}
            {items.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
                <BotanicalArtwork variant="sprig" className="mb-2 h-12 w-28 object-contain" />
                <div className="w-16 h-16 rounded-full bg-beige border border-border flex items-center justify-center mb-4 text-gold">
                  <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.2"
                      d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
                    />
                  </svg>
                </div>
                <h3 className="font-serif text-xl font-medium text-ink mb-2">
                  Your atelier bag is empty
                </h3>
                <p className="text-xs sm:text-sm text-muted font-light leading-relaxed max-w-xs mb-6">
                  Explore our handcrafted scented soy candles and everlasting floral bouquet curations.
                </p>
                <a
                  href="#offerings"
                  onClick={closeCart}
                  className="inline-block px-6 py-3 bg-ink text-cream text-xs tracking-[0.12em] uppercase transition-colors duration-300 hover:bg-gold"
                >
                  Explore Creations
                </a>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {items.map((item) => (
                  <div key={item.id} className="flex gap-3 py-4 first:pt-0 last:pb-0 sm:gap-4">
                    {/* Thumbnail */}
                    <div className="h-20 w-16 shrink-0 overflow-hidden border border-border bg-beige sm:h-24 sm:w-20">
                      <img
                        src={item.image}
                        alt={item.name}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    </div>

                    {/* Details */}
                    <div className="flex flex-col justify-between flex-1 min-w-0">
                      <div>
                      <div className="flex min-w-0 items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <span className="mb-0.5 block truncate text-[11px] uppercase tracking-[0.14em] text-gold">
                              {item.category === 'candles'
                                ? 'Artisanal Candle'
                                : item.category === 'bouquets'
                                  ? 'Floral Bouquet'
                                  : item.category === 'diffusers'
                                    ? 'Fragrance Diffuser'
                                    : item.category === 'home-decor'
                                      ? 'Home Décor'
                                      : 'Atelier Creation'}
                            </span>
                            <h4 className="m-0 line-clamp-2 break-words font-serif text-[15px] font-medium leading-5 text-ink sm:text-base">
                              {item.name}
                            </h4>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center text-muted transition-colors hover:text-ink"
                            title="Remove item"
                            aria-label={`Remove ${item.name}`}
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="1.5"
                                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                              />
                            </svg>
                          </button>
                        </div>
                        {item.subtitle && (
                          <p className="text-[11px] text-muted line-clamp-1 mt-0.5 m-0">
                            {item.subtitle}
                          </p>
                        )}
                        {item.variantTitle !== 'Standard' && item.variantTitle !== 'Default Title' && (
                          <p className="text-[11px] text-muted mt-0.5 m-0">{item.variantTitle}</p>
                        )}
                      </div>

                      {/* Quantity and Price */}
                      <div className="mt-3 flex min-w-0 items-center justify-between gap-2 border-t border-border/50 pt-2">
                        <div className="flex shrink-0 items-center border border-border bg-white">
                          <button
                            type="button"
                            onClick={() => item.quantity === 1
                              ? void removeItem(item.id)
                              : void updateQuantity(item.id, item.quantity - 1)}
                            disabled={isCartMutating}
                            className="flex min-h-11 min-w-11 items-center justify-center text-sm text-ink transition-colors hover:bg-beige"
                            aria-label="Decrease quantity"
                          >
                            -
                          </button>
                          <span className="w-8 text-center text-xs font-medium text-ink select-none">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => void updateQuantity(item.id, item.quantity + 1)}
                            disabled={isCartMutating || item.quantity >= 99}
                            className="flex min-h-11 min-w-11 items-center justify-center text-sm text-ink transition-colors hover:bg-beige"
                            aria-label="Increase quantity"
                          >
                            +
                          </button>
                        </div>
                        <span className="shrink-0 whitespace-nowrap text-right text-sm font-medium tabular-nums text-ink">
                          {formatMoney(
                            Number(item.unitPrice.amount) * item.quantity,
                            item.unitPrice.currencyCode,
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Drawer Footer */}
          {items.length > 0 && (
            <div className="space-y-4 border-t border-border bg-beige/40 p-4 sm:p-6">
              <div className="space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-3 text-muted">
                  <span className="shrink-0">Shipping</span>
                  <span className="min-w-0 max-w-[68%] break-words text-right font-medium text-ink">
                    {mode === 'preview' ? COMPLIMENTARY_SHIPPING_LABEL : 'Configured at checkout'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2">
                  <span className="font-serif text-lg font-medium text-ink">Subtotal</span>
                  <span className="shrink-0 whitespace-nowrap font-serif text-lg font-medium tabular-nums text-ink sm:text-xl">
                    {subtotalFormatted}
                  </span>
                </div>
                <p className="text-[11px] text-muted text-center pt-1 m-0">
                  {mode === 'preview'
                    ? 'Preview prices only · checkout is disabled.'
                    : mode === 'test'
                      ? 'Test mode · no live payment will be collected.'
                      : 'Taxes and shipping are confirmed securely at checkout.'}
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => void checkout()}
                  disabled={isCartMutating || status !== 'ready'}
                  className="block w-full px-2 py-3.5 text-center text-xs font-medium uppercase leading-5 tracking-[0.1em] text-cream shadow-sm transition-colors duration-300 hover:bg-gold bg-ink cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 sm:tracking-[0.14em]"
                >
                  {isCartMutating
                    ? 'Updating Bag…'
                    : mode === 'preview'
                      ? 'Checkout unavailable in preview'
                      : 'Proceed to Checkout →'}
                </button>
                <button
                  type="button"
                  onClick={closeCart}
                  className="w-full py-2.5 bg-transparent text-ink text-xs tracking-[0.1em] uppercase hover:underline transition-colors cursor-pointer text-center"
                >
                  Continue Shopping
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
