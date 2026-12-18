import { lazy, Suspense, useState, useEffect, useCallback } from 'react'
import AnnouncementBar from './components/AnnouncementBar'
import Header from './components/Header'
import Hero from './components/Hero'
import Testimonials from './components/Testimonials'
import ProductOfferings from './components/ProductOfferings'
import Story from './components/Story'
import Metrics from './components/Metrics'
import BrandCollaborations from './components/BrandCollaborations'
import Movements from './components/Movements'
import Collections from './components/Collections'
import WorkshopBooking from './components/WorkshopBooking'
import Experiences from './components/Experiences'
import ChristmasCollection from './components/ChristmasCollection'
import GiftingAtelier from './components/GiftingAtelier'
import Footer from './components/Footer'
import Reveal from './components/Reveal'
import { CartProvider } from './context/CartProvider'
import { useCart } from './context/cartContextDef'
import CartDrawer from './components/CartDrawer'
import CheckoutModal from './components/CheckoutModal'
import { customerRouteForPath } from './account/customerRoutes'
import { useStorefrontContent } from './context/StorefrontContentProvider'
import type { PolicyKey } from './components/PolicyPage'
import LoadingSkeleton from './components/LoadingSkeleton'
import { parseShopCategoryHash, type ShopCategory } from './components/productGallery'
const ShopPage = lazy(() => import('./components/ShopPage'))
const ProductPage = lazy(() => import('./components/ProductPage'))
const AdminApp = lazy(() => import('./admin/AdminApp'))
const CustomerApp = lazy(() => import('./account/CustomerApp'))
const GuestOrderPage = lazy(() => import('./account/GuestOrderPage'))
const NewsletterUnsubscribePage = lazy(() => import('./newsletter/NewsletterUnsubscribePage'))
const PolicyPage = lazy(() => import('./components/PolicyPage'))
const WorkshopPage = lazy(() => import('./components/WorkshopPage'))

function productHandleFromPath(pathname: string): string | null {
  if (pathname !== '/products' && !pathname.startsWith('/products/')) return null
  const match = pathname.match(/^\/products\/([^/]+)\/?$/)
  if (!match?.[1]) return ''
  try {
    return decodeURIComponent(match[1])
  } catch {
    return ''
  }
}

export default function App() {
  return <Suspense fallback={<LoadingSkeleton kind="page" label="Loading page" />}><AppRoutes /></Suspense>
}

function AppRoutes() {
  const path = typeof window !== 'undefined' ? window.location.pathname : '/'
  if (/^\/admin(?:\/|$)/.test(path)) return <AdminApp />
  if (path === '/newsletter/unsubscribe') return <NewsletterUnsubscribePage />
  if (path === '/order/lookup') return <GuestOrderPage />
  const policy = path.match(/^\/policies\/(shipping|returns|privacy|terms)$/)?.[1] as PolicyKey | undefined
  if (policy) return <PolicyPage policy={policy} />
  if (customerRouteForPath(path)) return <CustomerApp />
  return <StorefrontApp
    productHandle={productHandleFromPath(path)}
    isWorkshopPage={/^\/workshops\/?$/.test(path)}
    isGiftingPage={/^\/gifting\/?$/.test(path)}
  />
}

function StorefrontApp({ productHandle, isWorkshopPage, isGiftingPage }: { productHandle: string | null; isWorkshopPage: boolean; isGiftingPage: boolean }) {
  const [hash, setHash] = useState(() =>
    typeof window !== 'undefined' ? window.location.hash.toLowerCase() : ''
  )

  useEffect(() => {
    const handleHashChange = () => {
      const newHash = window.location.hash.toLowerCase()
      setHash(newHash)
      if (newHash && !newHash.startsWith('#shop') && newHash !== '#all-collections' && newHash !== '#') {
        setTimeout(() => {
          const el = document.querySelector(newHash)
          if (el) {
            el.scrollIntoView({ behavior: 'smooth' })
          }
        }, 50)
      } else {
        // Shop pages (#shop/...), the collections page and the bare homepage are views of their own, not in-page anchors: start at the top.
        window.scrollTo({ top: 0, behavior: 'instant' })
      }
    }

    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const navigateToHome = useCallback(() => {
    if (window.location.pathname !== '/') {
      window.location.assign('/')
      return
    }
    if (window.location.hash) {
      window.history.pushState(null, '', '/')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    }
    setHash('')
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [])

  const isShop = hash.startsWith('#shop')
  const isCollections = hash === '#all-collections'
  const shopCategory: ShopCategory = parseShopCategoryHash(hash)

  return (
    <CartProvider>
      <StorefrontPage isShop={isShop} isCollections={isCollections} shopCategory={shopCategory} productHandle={productHandle} isWorkshopPage={isWorkshopPage} isGiftingPage={isGiftingPage} navigateToHome={navigateToHome} />
    </CartProvider>
  )
}

function StorefrontPage({
  isShop,
  isCollections,
  shopCategory,
  productHandle,
  isWorkshopPage,
  isGiftingPage,
  navigateToHome,
}: {
  isShop: boolean
  isCollections: boolean
  shopCategory: ShopCategory
  productHandle: string | null
  isWorkshopPage: boolean
  isGiftingPage: boolean
  navigateToHome: () => void
}) {
  const { contentStatus } = useStorefrontContent()
  const { status: storefrontStatus } = useCart()

  return (
    <div className="bg-cream text-ink min-h-screen flex flex-col justify-between">
        <a href="#main-content" className="sr-only z-50 bg-ink px-4 py-3 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
        <div>
          <AnnouncementBar />
          <Header onNavigateHome={navigateToHome} />

          <div id="main-content" tabIndex={-1}>
          {isWorkshopPage ? (
            <WorkshopPage />
          ) : productHandle !== null ? (
            <ProductPage handle={productHandle} onNavigateHome={navigateToHome} />
          ) : isCollections ? (
            <main><Collections /></main>
          ) : isShop || isGiftingPage ? (
            <ShopPage
              category={isGiftingPage ? 'all' : shopCategory}
              isGiftingPage={isGiftingPage}
              onNavigateHome={navigateToHome}
            />
          ) : (
            <main>
              {storefrontStatus === 'loading' ? <LoadingSkeleton kind="home" label="Loading homepage" /> : <>
              {contentStatus === 'missing' && (
                <p className="border-y border-border bg-beige px-6 py-4 text-center text-sm text-muted" role="status">
                  Homepage content is being set up.
                </p>
              )}
              {contentStatus === 'unavailable' && (
                <p className="border-y border-border bg-beige px-6 py-4 text-center text-sm text-muted" role="alert">
                  Homepage content is temporarily unavailable. Please try again later.
                </p>
              )}
              <Hero />
              <Reveal><Story /></Reveal>
              <Reveal><ChristmasCollection /></Reveal>
              <Reveal><ProductOfferings /></Reveal>
              <Reveal><Movements /></Reveal>
              <WorkshopBooking />
              <Reveal><Experiences /></Reveal>
              <Reveal><GiftingAtelier /></Reveal>
              <Metrics />
              <Reveal><BrandCollaborations /></Reveal>
              <Testimonials />
              </>}
            </main>
          )}
          </div>
        </div>

        <Footer />
        <CartDrawer />
        <CheckoutModal />
    </div>
  )
}
