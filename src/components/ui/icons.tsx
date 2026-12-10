import type { ReactNode } from 'react'

const PATHS: Record<string, ReactNode> = {
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  search: <><circle cx="10.8" cy="10.8" r="6.3" /><path d="m16 16 4 4" /></>,
  account: <><circle cx="12" cy="8" r="3.2" /><path d="M5.2 20a6.8 6.8 0 0 1 13.6 0" /></>,
  bag: <><path d="M5 8.5h14l1 12H4l1-12Z" /><path d="M9 8.5V6a3 3 0 0 1 6 0v2.5" /></>,
  cart: <><path d="M3 4h2.5l2 11h10.5l2-8H6.5" /><circle cx="9.5" cy="19" r="1.2" /><circle cx="17" cy="19" r="1.2" /></>,
  arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
  arrowUpRight: <path d="M7 17 17 7M8 7h9v9" />,
  left: <path d="M15 5l-7 7 7 7" />,
  right: <path d="M9 5l7 7-7 7" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  candle: <><path d="M12 3c1.6 2 2 3.2 0 5-2-1.8-1.6-3 0-5Z" /><rect x="8" y="10" width="8" height="10" rx="1" /></>,
  cap: <><path d="m2 9 10-5 10 5-10 5L2 9Z" /><path d="M6 11.5V16c3 2.5 9 2.5 12 0v-4.5" /></>,
  gift: <><rect x="4" y="9" width="16" height="11" rx="1" /><path d="M3 9h18v-3H3zM12 6v14M12 6c-1-3-5-3-5-1s3 1 5 1Zm0 0c1-3 5-3 5-1s-3 1-5 1Z" /></>,
  truck: <><path d="M2 6h11v9H2zM13 9h4l3 3v3h-7" /><circle cx="6.5" cy="17" r="1.6" /><circle cx="16.5" cy="17" r="1.6" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
  pencil: <path d="M4 20l1-4L16 5l3 3L8 19l-4 1ZM14 7l3 3" />,
}

export type IconName = keyof typeof PATHS

export function Icon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className}>{PATHS[name]}</svg>
}
