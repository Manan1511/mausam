import type { CSSProperties, ReactNode } from 'react'

/**
 * Endless sideways drift. The items are repeated until one copy is at least `minItems` long, then the copy is
 * doubled so translating the track by -50% loops without a jump. Pauses on hover or focus; with reduced motion
 * it stands still and scrolls by hand.
 */
export default function Marquee({ label, items, minItems = 6, secondsPerItem = 6, reverse = false }: {
  label: string
  items: ReactNode[]
  minItems?: number
  secondsPerItem?: number
  reverse?: boolean
}) {
  if (items.length === 0) return null

  const loop = Array.from({ length: Math.ceil(minItems / items.length) }, () => items).flat()
  const copy = (hidden: boolean) => (
    <ul className="m-0 flex list-none gap-4 p-0 pr-4 motion-reduce:pr-0" {...(hidden ? { 'aria-hidden': true, inert: true } : {})}>
      {loop.map((item, index) => <li key={index} className="flex">{item}</li>)}
    </ul>
  )

  return (
    <div
      role="region"
      aria-label={label}
      className={`marquee ${reverse ? 'marquee-reverse' : ''} overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)] motion-reduce:overflow-x-auto motion-reduce:[mask-image:none]`}
    >
      <div className="marquee-track flex" style={{ '--marquee-duration': `${loop.length * secondsPerItem}s` } as CSSProperties}>
        {copy(false)}
        <div className="contents motion-reduce:hidden">{copy(true)}</div>
      </div>
    </div>
  )
}
