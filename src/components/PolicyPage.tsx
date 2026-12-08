import { useEffect, useState } from 'react'
import LoadingSkeleton from './LoadingSkeleton'
import { StorefrontApiError, storefrontApi } from '../services/storefrontApi'
import { BotanicalBloomMark, BotanicalDivider } from './BotanicalGraphics'

export type PolicyKey = 'shipping' | 'returns' | 'privacy' | 'terms'

const POLICY_LABELS: Record<PolicyKey, string> = {
  shipping: 'Shipping & Delivery',
  returns: 'Returns & Refunds',
  privacy: 'Privacy Policy',
  terms: 'Terms & Conditions',
}

export default function PolicyPage({ policy }: { policy: PolicyKey }) {
  const [content, setContent] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void Promise.resolve().then(async () => {
      try {
        const settings = await storefrontApi.getPublicSettings()
        if (active) setContent(settings.policies[policy])
      } catch (cause) {
        if (active) setError(cause instanceof StorefrontApiError ? cause.message : 'Policy details are temporarily unavailable.')
      } finally {
        if (active) setLoading(false)
      }
    })
    return () => { active = false }
  }, [policy])

  return <div className="min-h-screen bg-white text-ink">
    <header className="border-b border-border bg-white">
      <div className="mx-auto flex min-h-[68px] max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
         <a href="/" className="inline-flex items-center gap-2 font-serif text-lg font-medium tracking-[0.06em] text-ink sm:text-xl" aria-label="Mausam Artwork home">
           <BotanicalBloomMark className="h-3.5 w-3.5 text-gold" />Mausam Artwork<BotanicalBloomMark className="h-3.5 w-3.5 text-gold" />
         </a>
        <a href="/" className="inline-flex min-h-11 items-center text-[11px] font-medium uppercase tracking-[0.1em] text-muted underline underline-offset-4">Continue shopping</a>
      </div>
    </header>
    <main className="mx-auto min-h-[70vh] w-full max-w-3xl px-4 py-12 sm:px-8 sm:py-20">
      <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">Customer care</p>
      <h1 className="m-0 font-serif text-3xl font-semibold leading-tight sm:text-4xl">{POLICY_LABELS[policy]}</h1>
       <BotanicalDivider className="mt-6 h-7 w-44 text-gold/80" />
      {loading && <LoadingSkeleton kind="text" label="Loading policy" />}
      {error && <p className="mt-8 border border-red-300 bg-red-50 p-5 text-sm text-red-900" role="alert">{error}</p>}
      {!loading && !error && <div className="mt-8 min-h-40 border-t border-border bg-white py-6 text-sm leading-7 text-[#514941] sm:py-8">
        {content?.trim()
          ? <div className="whitespace-pre-wrap">{content.split(/(\r\n?|\n|\u2028|\u2029)/u).map((part, index) =>
            /^(?:\r\n?|\n|\u2028|\u2029)$/u.test(part) ? <br key={index} /> : part
          )}</div>
          : <p className="m-0">This policy has not been published yet. Please contact customer care for assistance.</p>}
      </div>}
      <nav aria-label="Store policies" className="mt-6 flex flex-wrap gap-x-5 gap-y-3 text-xs">
        {(Object.keys(POLICY_LABELS) as PolicyKey[]).filter((key) => key !== policy).map((key) => <a key={key} href={`/policies/${key}`} className="text-ink underline underline-offset-4">{POLICY_LABELS[key]}</a>)}
      </nav>
    </main>
    <footer className="border-t border-border px-5 py-8 text-center text-[11px] text-muted">© 2026 Mausam Artwork · Crafted with care in India</footer>
  </div>
}
