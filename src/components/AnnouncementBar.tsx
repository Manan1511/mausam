import { useStorefrontContent } from '../context/StorefrontContentProvider'

export default function AnnouncementBar() {
  const { content, mode } = useStorefrontContent()
  const text = mode === 'preview'
    ? 'Hand-Poured Candles · Everlasting Bouquets · Crafted with Love in India'
    : content?.announcement.enabled ? content.announcement.text : ''
  if (!text) return null

  return (
    <div className="bg-tan px-4 py-2.5 text-center font-serif text-xs uppercase tracking-[0.1em] text-white sm:text-sm sm:tracking-[0.12em]">
      {text}
    </div>
  )
}
