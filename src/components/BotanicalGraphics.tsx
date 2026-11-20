type GraphicProps = {
  className?: string
}

type BotanicalArtworkProps = GraphicProps & {
  variant?: 'blossoms' | 'branch' | 'sprig'
}

const BOTANICAL_ARTWORK = {
  blossoms: '/images/decorative/botanical-blossoms-01.webp',
  branch: '/images/decorative/botanical-blossoms-02.webp',
  sprig: '/images/decorative/botanical-blossoms-03.webp',
} as const

export function BotanicalArtwork({ variant = 'blossoms', className = '' }: BotanicalArtworkProps) {
  return (
    <img
      src={BOTANICAL_ARTWORK[variant]}
      alt=""
      aria-hidden="true"
      draggable={false}
      loading="lazy"
      decoding="async"
      className={`pointer-events-none select-none ${className}`}
    />
  )
}

export function BotanicalBloomMark({ className = '' }: GraphicProps) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 48 48" fill="none" className={className}>
      <g stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
        <path d="M24 21.5C18.1 17.2 17.2 10.9 24 5.5c6.8 5.4 5.9 11.7 0 16Z" />
        <path d="M26.5 24C30.8 18.1 37.1 17.2 42.5 24c-5.4 6.8-11.7 5.9-16 0Z" />
        <path d="M24 26.5c5.9 4.3 6.8 10.6 0 16-6.8-5.4-5.9-11.7 0-16Z" />
        <path d="M21.5 24c-4.3 5.9-10.6 6.8-16 0 5.4-6.8 11.7-5.9 16 0Z" />
        <circle cx="24" cy="24" r="2.1" />
        <path d="M24 2v2M46 24h-2M24 46v-2M2 24h2" />
      </g>
    </svg>
  )
}

export function BotanicalSprig({ className = '' }: GraphicProps) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 180 190" fill="none" className={className}>
      <g stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M30 166C59 143 79 118 96 91c14-22 27-49 39-75" />
        <path d="M53 147c-19 1-31-10-35-27 18-1 31 9 35 27Z" />
        <path d="M53 147c-8-12-18-21-30-27" />
        <path d="M76 121c-19-2-29-14-30-31 18 2 29 13 30 31Z" />
        <path d="M76 121c-7-13-16-23-27-31" />
        <path d="M96 91c-17-7-24-21-20-38 17 7 24 20 20 38Z" />
        <path d="M96 91c-3-15-9-27-18-38" />
        <path d="M116 54c-14-11-16-26-7-41 14 11 17 25 7 41Z" />
        <path d="M116 54c2-15 0-28-7-41" />
        <path d="M88 104c14 1 25-7 29-20-14-1-25 7-29 20Z" />
        <path d="M88 104c10-8 20-14 29-20" />
        <path d="M105 72c14 0 24-9 27-22-14 0-24 8-27 22Z" />
        <path d="M105 72c9-9 18-16 27-22" />
        <path d="M131 17c-3-6-1-11 4-15 5 4 6 9 3 15" />
        <path d="M138 16c4-6 9-7 15-4-2 6-6 9-13 8" />
      </g>
    </svg>
  )
}

export function BotanicalDivider({ className = '' }: GraphicProps) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 240 36" fill="none" className={className}>
      <g stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 18h91M147 18h91M120 29V7" />
        <path d="M120 20c-10-1-16-7-17-15 9 1 15 6 17 15Z" />
        <path d="M120 20c10-1 16-7 17-15-9 1-15 6-17 15Z" />
        <path d="M120 29c-8-1-12-5-13-11 7 1 11 4 13 11Z" />
        <path d="M120 29c8-1 12-5 13-11-7 1-11 4-13 11Z" />
      </g>
    </svg>
  )
}
