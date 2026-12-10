import { useId, useState } from 'react'
import { useCategoryProducts } from '../hooks/useCategoryProducts'
import type { StoreProductCategory } from '../types/commerce'
import ProductTile from './ProductTile'
import Button from './ui/Button'
import SectionHeading from './ui/SectionHeading'
import { Icon } from './ui/icons'

const TABS: Array<{ id: StoreProductCategory; label: string }> = [
  { id: 'candles', label: 'Candles' },
  { id: 'bouquets', label: 'Bouquets' },
]

export default function ProductOfferings() {
  const [active, setActive] = useState<StoreProductCategory>('candles')
  const baseId = useId()
  const { status, products } = useCategoryProducts(active, 4)
  if (status === 'unavailable') return null

  return (
    <section id="offerings" aria-labelledby={`${baseId}-heading`} className="scroll-mt-28 bg-cream py-14 sm:py-20">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
        <SectionHeading id={`${baseId}-heading`} title="What do we offer" />

        <div role="tablist" aria-label="Product categories" className="mt-6 flex items-center justify-center gap-6 sm:gap-10">
          {TABS.map((tab, index) => (
            <span key={tab.id} className="flex items-center gap-6 sm:gap-10">
              {index > 0 && <span aria-hidden="true" className="font-serif text-2xl text-ink/60">/</span>}
              <button
                type="button"
                role="tab"
                id={`${baseId}-${tab.id}`}
                aria-selected={active === tab.id}
                aria-controls={`${baseId}-panel`}
                tabIndex={active === tab.id ? 0 : -1}
                onClick={() => setActive(tab.id)}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
                  const next = TABS[(TABS.findIndex((item) => item.id === active) + 1) % TABS.length]
                  setActive(next.id)
                  document.getElementById(`${baseId}-${next.id}`)?.focus()
                }}
                className={`min-h-11 border-b-2 px-1 font-serif text-2xl transition-colors duration-300 sm:text-3xl ${active === tab.id ? 'border-maroon text-ink' : 'border-transparent text-ink/70 hover:text-ink'}`}
              >
                {tab.label}
              </button>
            </span>
          ))}
        </div>

        <div key={active} id={`${baseId}-panel`} role="tabpanel" aria-labelledby={`${baseId}-${active}`} className="mt-8 grid grid-cols-2 gap-x-2 gap-y-6 sm:mt-10 sm:gap-x-3 lg:grid-cols-4">
          {status === 'loading'
            ? Array.from({ length: 4 }, (_, index) => <div key={index} aria-hidden="true"><div className="aspect-[6/7] bg-beige" /><div className="mx-auto mt-3 h-5 w-2/3 rounded bg-beige" /></div>)
            : products.map((product, index) => <div key={product.id} className="animate-rise" style={{ '--rise-delay': `${index * 80}ms` } as React.CSSProperties}><ProductTile product={product} rounded={false} centered showPrice={false} showCart={false} sizes="(max-width: 1024px) 50vw, 25vw" /></div>)}
        </div>

        <div className="mt-10 text-center">
          <Button href={`#shop/${active}`} variant="solid">Discover More <Icon name="candle" className="h-[18px] w-[18px]" /></Button>
        </div>
      </div>
    </section>
  )
}
