import { useId } from 'react'

const STAR = 'M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.8l6-.8z'

/** Five-star rating, whole or fractional (4.5 shows a half star). `className` sizes each star. */
export default function Stars({ rating, className = 'h-5 w-5' }: { rating: number; className?: string }) {
  const id = useId()
  return (
    <div role="img" aria-label={`${rating} out of 5 stars`} className="flex gap-0.5 text-star">
      {Array.from({ length: 5 }, (_, index) => {
        const fill = Math.max(0, Math.min(1, rating - index))
        const gradient = `${id}-${index}`
        return (
          <svg key={index} aria-hidden="true" viewBox="0 0 24 24" className={className} strokeWidth="1.5" stroke="currentColor" fill={`url(#${gradient})`}>
            <defs>
              <linearGradient id={gradient}>
                <stop offset={fill} stopColor="currentColor" />
                <stop offset={fill} stopColor="transparent" />
              </linearGradient>
            </defs>
            <path d={STAR} strokeLinejoin="round" />
          </svg>
        )
      })}
    </div>
  )
}
