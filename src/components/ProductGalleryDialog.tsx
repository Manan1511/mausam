import { useEffect, useRef, useState } from 'react'
import type { StorefrontImage } from '../types/commerce'
import { responsiveImageAttributes, stepProductGalleryIndex } from './productGallery'

interface ProductGalleryDialogProps {
  images: readonly StorefrontImage[]
  title: string
  initialIndex?: number
  onClose: () => void
}

export default function ProductGalleryDialog({ images, title, initialIndex = 0, onClose }: ProductGalleryDialogProps) {
  const [activeIndex, setActiveIndex] = useState(() => Math.min(Math.max(0, initialIndex), images.length - 1))
  const [zoomed, setZoomed] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const activeImage = images[activeIndex]

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      const dialog = dialogRef.current
      if (!dialog) return
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (images.length > 1 && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
        event.preventDefault()
        setActiveIndex((current) => stepProductGalleryIndex(current, images.length, event.key === 'ArrowRight' ? 'next' : 'previous'))
        setZoomed(false)
        return
      }
      if (event.key !== 'Tab') return
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.getAttribute('aria-hidden') !== 'true')
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault()
        first?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [images.length, onClose])

  if (!activeImage) return null
  const showPrevious = () => setActiveIndex((current) => stepProductGalleryIndex(current, images.length, 'previous'))
  const showNext = () => setActiveIndex((current) => stepProductGalleryIndex(current, images.length, 'next'))
  const imageAttributes = responsiveImageAttributes(activeImage, '100vw')

  return <div
    className="fixed inset-0 z-[90] flex items-center justify-center bg-ink/75 p-3 sm:p-5"
    role="presentation"
    onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
  >
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-gallery-title"
      aria-describedby="product-gallery-count"
      className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-cream shadow-2xl outline-none sm:max-h-[92dvh]"
    >
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6 sm:py-4">
        <div className="min-w-0">
          <h2 id="product-gallery-title" className="m-0 truncate font-serif text-lg sm:text-xl">{title}</h2>
          <p id="product-gallery-count" aria-live="polite" className="mb-0 mt-0.5 text-xs text-muted">Image {activeIndex + 1} of {images.length}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => setZoomed((value) => !value)} aria-pressed={zoomed} aria-label={zoomed ? 'Zoom out of product image' : 'Zoom in on product image'} className="inline-flex min-h-11 items-center gap-2 border border-border bg-white px-3 text-sm text-ink hover:bg-beige">
            <ZoomIcon zoomed={zoomed} />
            <span>{zoomed ? 'Zoom out' : 'Zoom in'}</span>
          </button>
          <button ref={closeButtonRef} type="button" onClick={onClose} className="min-h-11 min-w-11 shrink-0 border border-border bg-white px-3 text-sm text-ink hover:bg-beige" aria-label="Close image gallery">Close</button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <div tabIndex={zoomed ? 0 : -1} aria-label={zoomed ? 'Zoomed product image. Scroll to inspect details.' : undefined} className={`relative flex min-h-[38dvh] flex-1 overflow-auto overscroll-contain bg-beige px-12 py-3 no-scrollbar sm:min-h-0 sm:px-16 sm:py-5 ${zoomed ? 'items-start justify-start' : 'items-center justify-center'}`}>
          <img
            key={activeImage.id}
            {...imageAttributes}
            alt={activeImage.altText || title}
            loading="eager"
            decoding="async"
            fetchPriority="high"
            className={`shrink-0 rounded-md object-contain transition-[width] duration-200 ${zoomed ? 'h-auto w-[160%] max-h-none max-w-none sm:w-[140%]' : 'max-h-[58dvh] max-w-full sm:max-h-[76dvh]'}`}
          />
          {images.length > 1 && <>
            {!zoomed && <>
              <button type="button" onClick={showPrevious} aria-label="Previous product image" className="absolute left-2 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-cream/95 text-xl text-ink shadow-sm sm:left-4">‹</button>
              <button type="button" onClick={showNext} aria-label="Next product image" className="absolute right-2 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-cream/95 text-xl text-ink shadow-sm sm:right-4">›</button>
            </>}
          </>}
        </div>

        {images.length > 1 && <nav aria-label="Product gallery images" className="flex max-h-28 shrink-0 gap-2 overflow-x-auto border-t border-border bg-cream p-2.5 sm:max-h-none sm:w-28 sm:flex-col sm:overflow-y-auto sm:overflow-x-hidden sm:border-l sm:border-t-0 sm:p-3">
          {images.map((image, index) => <button
            key={image.id}
            type="button"
            onClick={() => { setActiveIndex(index); setZoomed(false) }}
            aria-label={`Show image ${index + 1} of ${images.length}`}
            aria-current={index === activeIndex ? 'true' : undefined}
            className={`h-[4.5rem] w-[4.5rem] shrink-0 overflow-hidden rounded-md border-2 bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:h-20 sm:w-full ${index === activeIndex ? 'border-ink' : 'border-transparent'}`}
          >
            <img src={image.thumbnailUrl || image.url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
          </button>)}
        </nav>}
      </div>
    </section>
  </div>
}

function ZoomIcon({ zoomed }: { zoomed: boolean }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0">
    <circle cx="10.8" cy="10.8" r="6.3" />
    <path d="m16 16 4 4" />
    {zoomed ? <path d="M8 10.8h5.6" /> : <path d="M10.8 8v5.6M8 10.8h5.6" />}
  </svg>
}
