import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react'

export type ButtonVariant = 'solid' | 'pill' | 'light' | 'outline' | 'link'

const BASE = 'inline-flex items-center justify-center gap-2 text-center font-medium transition duration-200 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50'

const VARIANTS: Record<ButtonVariant, string> = {
  solid: 'min-h-12 hover:-translate-y-0.5 hover:shadow-lg rounded-md bg-maroon px-8 text-sm tracking-[0.04em] text-white hover:bg-cocoa hover:text-white',
  pill: 'min-h-12 hover:-translate-y-0.5 hover:shadow-lg rounded-full bg-cocoa px-7 text-sm tracking-[0.04em] text-white hover:bg-maroon hover:text-white',
  light: 'min-h-12 bg-white/95 px-9 text-xs uppercase tracking-[0.2em] text-ink hover:bg-white hover:text-ink',
  outline: 'min-h-11 rounded-full border border-ink px-6 text-sm text-ink hover:bg-ink hover:text-cream',
  link: 'min-h-11 text-base text-ink underline decoration-ink/60 underline-offset-8 hover:text-maroon',
}

type Common = { variant?: ButtonVariant; className?: string; children: ReactNode }

/** One button for the storefront. Renders a link when `href` is given, otherwise a real button. */
export default function Button(props: Common & (({ href: string } & AnchorHTMLAttributes<HTMLAnchorElement>) | ({ href?: undefined } & ButtonHTMLAttributes<HTMLButtonElement>))) {
  const { variant = 'solid', className = '', children, ...rest } = props
  const classes = `${BASE} ${VARIANTS[variant]} ${className}`
  if ('href' in rest && rest.href !== undefined) {
    return <a {...(rest as AnchorHTMLAttributes<HTMLAnchorElement>)} className={classes}>{children}</a>
  }
  return <button type="button" {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)} className={classes}>{children}</button>
}
