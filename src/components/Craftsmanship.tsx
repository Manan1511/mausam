import { craftFeatures } from '../data'
import { useStorefrontContent } from '../context/StorefrontContentProvider'

const DEFAULT_IMAGE = { url: '/images/products/bouquet-keepsake-arrangement.webp', altText: 'Everlasting rose keepsake arrangement with pearls and ribbon' }

export default function Craftsmanship() {
  const { content, mode } = useStorefrontContent()
  if (mode === 'live' && !content) return null

  const craftsmanship = content?.craftsmanship
  const features = mode === 'preview'
    ? craftFeatures
    : craftsmanship?.features ?? []
  const title = craftsmanship?.title ?? 'The Art of Clean Botanical Craft'
  const body = craftsmanship?.body ?? 'Every piece is poured and arranged with mindfulness, using 100% natural wax, premium phthalate-free oils, and everlasting botanical blooms.'
  const image = (mode === 'live' ? craftsmanship?.image : null) ?? DEFAULT_IMAGE

  return (
    <section id="services" className="scroll-mt-28 bg-white py-12 sm:py-16 lg:py-20">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="grid gap-7 lg:grid-cols-[0.8fr_1.2fr] lg:items-end lg:gap-16">
          <div>
            <h2 className="m-0 max-w-[16ch] font-serif text-3xl font-semibold leading-[1.06] text-ink sm:text-4xl">{title}</h2>
            {body && <p className="mb-0 mt-4 max-w-[58ch] text-sm leading-6 text-[#5d554d]">{body}</p>}
          </div>
          <div className="max-h-72 overflow-hidden bg-white lg:max-h-80">
            <img src={image.url} alt={image.altText ?? title} loading="lazy" decoding="async" className="h-full max-h-72 w-full object-cover object-[50%_35%] lg:max-h-80" />
          </div>
        </div>
        {features.length > 0 && <ul className="mt-9 grid list-none gap-x-8 gap-y-7 border-t border-border p-0 pt-6 sm:grid-cols-2 lg:mt-12 lg:grid-cols-3">
          {features.map((feature, index) => (
            <li key={`${feature.title}-${index}`} className="min-w-0">
              <h3 className="m-0 font-serif text-xl font-semibold leading-tight text-ink sm:text-2xl">{feature.title}</h3>
              <p className="mb-0 mt-2 line-clamp-3 text-xs leading-5 text-muted sm:text-[13px] sm:leading-6">{feature.description}</p>
            </li>
          ))}
        </ul>}
      </div>
    </section>
  )
}
