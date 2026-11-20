import { useState } from 'react'
import { ApiClientError } from '../services/apiClient'
import { newsletterApi } from '../services/newsletterApi'
import { BotanicalBloomMark } from '../components/BotanicalGraphics'

export default function NewsletterUnsubscribePage() {
  const token = new URLSearchParams(window.location.search).get('token') ?? ''
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function unsubscribe() {
    setBusy(true)
    setError(null)
    try {
      setMessage((await newsletterApi.unsubscribe(token)).message)
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unsubscribe could not be completed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-[100dvh] bg-cream text-ink">
      <header className="border-b border-border px-5 py-5 sm:px-8"><a href="/" className="inline-flex items-center gap-2 font-serif text-lg font-semibold tracking-[0.12em]" aria-label="Mausam Artwork home"><BotanicalBloomMark className="h-3.5 w-3.5 text-gold" />MAUSAM ARTWORK<BotanicalBloomMark className="h-3.5 w-3.5 text-gold" /></a></header>
      <main className="mx-auto max-w-xl px-4 py-12 sm:px-8 sm:py-20">
        <section className="border border-border bg-white p-5 sm:p-9">
          <div className="mb-5 h-1 w-12 bg-gold" />
          <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-gold">Seasonal notes</p>
          <h1 className="m-0 font-serif text-3xl font-medium">Unsubscribe</h1>
          <p className="mt-3 text-sm leading-6 text-muted">Confirm below to stop receiving seasonal releases and stories from Mausam Artwork.</p>
          {!token && <p className="mt-5 text-sm text-red-900" role="alert">This link is missing its unsubscribe token.</p>}
          {error && <p className="mt-5 border border-red-300 bg-red-50 p-3 text-sm text-red-900" role="alert">{error}</p>}
          {message && <p className="mt-5 border border-border bg-beige p-3 text-sm" role="status">{message}</p>}
          {!message && token && <>
            <label className="mt-6 flex items-start gap-3 text-sm leading-6"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1" />Yes, unsubscribe this email address.</label>
            <button type="button" onClick={() => void unsubscribe()} disabled={!confirmed || busy} className="admin-primary-button mt-5 min-h-12 w-full disabled:opacity-50">{busy ? 'Updating…' : 'Confirm unsubscribe'}</button>
          </>}
          <a href="/" className="mt-5 inline-block text-xs text-muted underline underline-offset-4">Return to Mausam Artwork</a>
        </section>
      </main>
    </div>
  )
}
