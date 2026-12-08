import { useStorefrontContent } from '../context/StorefrontContentProvider'

export default function AnnouncementBar() {
  const { content, mode } = useStorefrontContent()
  const text = mode === 'preview'
    ? 'Hand-Poured Scented Candles | Bespoke Everlasting Bouquets | Crafted with Love in India'
    : content?.announcement.enabled ? content.announcement.text : ''
  if (!text) return null

  return (
    <div className="bg-ink px-4 py-2.5 text-center font-sans text-xs font-medium uppercase tracking-[0.14em] text-cream">
      {text}
    </div>
  )
}
