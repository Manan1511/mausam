import { useEffect, useState } from 'react'
import { useCart } from '../context/cartContextDef'
import { storefrontApi } from '../services/storefrontApi'
import { CONTACT } from '../content/contact'

const WORKSHOP_MESSAGE = "Hi, I'm interested in booking a Mausam workshop. Could you share details about upcoming sessions?"

function normalizeWhatsappPhone(value: string): string | null {
  const digits = value.replace(/\D/g, '')
  if (digits === '919876543210' || digits === '9876543210') return null
  if (digits.length === 10) return `91${digits}`
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`
  if (digits.length >= 11 && digits.length <= 15 && !digits.startsWith('0')) return digits
  return null
}

function workshopWhatsappHref(contact: string): string | null {
  const value = contact.trim()
  if (!value) return null

  const urlValue = /^https:\/\//i.test(value)
    ? value
    : /^(?:www\.)?wa\.me\//i.test(value)
      ? `https://${value}`
      : null

  if (urlValue) {
    try {
      const url = new URL(urlValue)
      const host = url.hostname.toLowerCase()
      if (!['wa.me', 'www.wa.me', 'api.whatsapp.com'].includes(host)) return null

      if (host === 'api.whatsapp.com') {
        const phone = normalizeWhatsappPhone(url.searchParams.get('phone') ?? '')
        if (!phone) return null
        url.searchParams.set('phone', phone)
      } else {
        const segments = url.pathname.split('/').filter(Boolean)
        const isMessageLink = segments[0] === 'message' && Boolean(segments[1])
        if (!isMessageLink) {
          const phone = normalizeWhatsappPhone(segments[0] ?? '')
          if (!phone) return null
          url.pathname = `/${phone}`
        }
      }

      url.searchParams.set('text', WORKSHOP_MESSAGE)
      return url.toString()
    } catch {
      return null
    }
  }

  const phone = normalizeWhatsappPhone(value)
  return phone ? `https://wa.me/${phone}?text=${encodeURIComponent(WORKSHOP_MESSAGE)}` : null
}

/** WhatsApp link for workshop enquiries: the number saved in the admin, else the default contact. */
export function useWorkshopInquiry(): string | null {
  const { mode } = useCart()
  const fallbackHref = workshopWhatsappHref(CONTACT.phone)
  const [bookingHref, setBookingHref] = useState<string | null>(fallbackHref)

  useEffect(() => {
    if (mode === 'preview') {
      setBookingHref(fallbackHref)
      return
    }

    let active = true
    void storefrontApi.getPublicContact()
      .then((settings) => {
        if (active) setBookingHref(workshopWhatsappHref(settings.whatsapp) ?? fallbackHref)
      })
      .catch(() => {
        if (active) setBookingHref(fallbackHref)
      })

    return () => { active = false }
  }, [mode, fallbackHref])

  return bookingHref
}
