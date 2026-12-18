import { useChristmasProducts } from '../hooks/useChristmasProducts'
import ProductTile from './ProductTile'
import SectionHeading from './ui/SectionHeading'

/** Seasonal range, shown as ordinary products with price and add to bag. Hidden until there is at least one. */
export default function ChristmasCollection() {
  const { status, products } = useChristmasProducts()
  if (status !== 'ready' || products.length === 0) return null

  return (
    <section id="christmas" aria-labelledby="christmas-heading" className="scroll-mt-28 bg-cream py-14 sm:py-20">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
        <SectionHeading id="christmas-heading" label="Festive Season" title="Christmas Collection" subtitle="Festive candles, made by hand." className="mb-10 [&_p]:text-lg [&_p>span]:hidden" />
        <div className="grid grid-cols-2 gap-x-2 gap-y-6 sm:gap-x-3 lg:grid-cols-4">
          {products.map((product) => <ProductTile key={product.id} product={product} sizes="(max-width: 1024px) 50vw, 25vw" />)}
        </div>
      </div>
    </section>
  )
}
