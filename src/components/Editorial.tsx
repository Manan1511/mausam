import { ambientMoments } from '../data'
import { useStorefrontContent } from '../context/StorefrontContentProvider'
import { productPagePath } from './productGallery'
import { BotanicalDivider } from './BotanicalGraphics'

export default function Editorial() {
  const { content, mode } = useStorefrontContent()
  if (mode === 'live' && !content) return null

  const moments = mode === 'preview'
    ? ambientMoments.map((item) => ({ ...item, imageUrl: item.image }))
    : (content?.editorial.moments ?? []).map((item) => ({
      ...item,
      imageUrl: item.image?.url ?? null,
    }))
  const eyebrow = content?.editorial.eyebrow ?? 'Editorial'
  const title = content?.editorial.title ?? 'Ambient Moments'

  return (
    <section className="bg-cream py-14 sm:py-18 lg:py-24">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="mb-6 flex justify-center sm:mb-8">
          <BotanicalDivider className="h-7 w-48 text-gold" />
        </div>
        <div className="mb-8 max-w-2xl sm:mb-10 lg:mb-12">
          {eyebrow && <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.15em] text-muted">{eyebrow}</p>}
          <h2 className="m-0 font-serif text-3xl font-semibold leading-[1.05] text-ink sm:text-4xl lg:text-5xl">{title}</h2>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4 lg:gap-6">
          {moments.map((item, index) => (
            <EditorialCard
              key={`${item.label}-${index}`}
              label={item.label}
              tag={item.tag}
              imageUrl={item.imageUrl}
              productHandle={item.productHandle}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

function EditorialCard({
  label,
  tag,
  imageUrl,
  productHandle,
}: {
  label: string
  tag: string
  imageUrl: string | null
  productHandle: string
}) {
  const contents = (
    <figure className="m-0 flex h-full min-w-0 flex-col">
      <div className="aspect-[4/3] overflow-hidden rounded-sm bg-[#eee9e2] sm:rounded-md">
        {imageUrl && <img src={imageUrl} alt={label} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.025]" />}
      </div>
      <figcaption className="flex min-h-[132px] flex-1 flex-col justify-between border-b border-border py-3 sm:min-h-[126px] sm:py-4">
        <div className="min-w-0">
          <span className="line-clamp-2 block min-h-12 font-serif text-base leading-6 text-ink sm:text-lg">{label}</span>
          <span className="mt-1 line-clamp-2 block min-h-8 text-[10px] leading-4 uppercase tracking-[0.1em] text-muted sm:text-[11px]">{tag || '\u00a0'}</span>
        </div>
        <span className="mt-3 flex items-center justify-between gap-2 text-[10px] font-medium uppercase tracking-[0.1em] text-ink sm:text-[11px]">
          <span>{productHandle ? 'View product' : 'Shop the collection'}</span>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1">
            <path d="M4 12h15m0 0-6-6m6 6-6 6" />
          </svg>
        </span>
      </figcaption>
    </figure>
  )

  return (
    <a
      href={productHandle ? productPagePath(productHandle) : '/#shop'}
      aria-label={productHandle ? `View product for ${label}` : `Shop the collection: ${label}`}
      className="group block min-w-0 text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
    >
      {contents}
    </a>
  )
}
