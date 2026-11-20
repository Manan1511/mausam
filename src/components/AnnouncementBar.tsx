import { useStorefrontContent } from '../context/StorefrontContentProvider'

export default function AnnouncementBar() {
  const { content, mode } = useStorefrontContent()
  const text = mode === 'preview'
    ? 'Hand-Poured Scented Candles | Bespoke Everlasting Bouquets | Crafted with Love in India'
    : content?.announcement.enabled ? content.announcement.text : ''
  if (!text) return null

  return (
    <div className="border-b border-[#e7e1d8] bg-[#f4f1ec] px-4 py-2 text-center font-sans text-xs font-medium tracking-[0.04em] text-[#403a34]">
      {text}
    </div>
  )
}
