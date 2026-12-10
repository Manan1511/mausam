import type { ElementType, ReactNode } from 'react'

/** Optional spaced label, serif title (with an optional italic tail), optional italic subtitle between hairlines. */
export default function SectionHeading({
  id, label, title, italic, subtitle, align = 'center', as: Tag = 'h2', className = '',
}: {
  id?: string
  label?: string
  title: ReactNode
  italic?: string
  subtitle?: string
  align?: 'center' | 'left'
  as?: ElementType
  className?: string
}) {
  const center = align === 'center'
  return (
    <div className={`${center ? 'text-center' : 'text-left'} ${className}`}>
      {label && <p className="m-0 mb-3 text-xs font-medium uppercase tracking-[0.3em] text-ink/80">{label}</p>}
      <Tag id={id} className="m-0 font-serif text-[clamp(2rem,4.2vw,3.4rem)] font-medium leading-[1.05] text-ink">
        {title}{italic && <> <em className="font-normal italic">{italic}</em></>}
      </Tag>
      {subtitle && (
        <p className={`m-0 mt-3 flex items-center gap-4 font-serif text-xl italic text-ink/85 sm:text-2xl ${center ? 'justify-center' : ''}`}>
          {center && <span aria-hidden="true" className="hidden h-px w-14 bg-ink/50 sm:block" />}
          {subtitle}
          {center && <span aria-hidden="true" className="hidden h-px w-14 bg-ink/50 sm:block" />}
        </p>
      )}
    </div>
  )
}
