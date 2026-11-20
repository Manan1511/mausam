import { useEffect, useState, type FormEvent } from 'react'
import { AdminApiError, adminApi } from './adminApi'
import type { AdminStoreSettings } from './adminTypes'
import { formatPaiseInput, parsePaiseInput } from './productDraft'

const DEFAULT_SETTINGS: AdminStoreSettings = {
  shipping: { enabled: true, flatRatePaise: 0, freeShippingThresholdPaise: null, serviceRegions: ['IN'], allowedPostalCodes: [] },
  tax: { inclusive: true, rateBasisPoints: 0 },
  contact: { email: '', phone: '', whatsapp: '' },
  policies: { shipping: '', returns: '', privacy: '', terms: '' },
}

function TextInput({ label, value, onChange, type = 'text', ...props }: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  return <label className="block text-xs font-medium">{label}<input {...props} type={type} value={value} onChange={(event) => onChange(event.target.value)} className="admin-input mt-1" /></label>
}

function TextArea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="block text-xs font-medium">{label}<textarea value={value} maxLength={20_000} onChange={(event) => onChange(event.target.value)} className="admin-input mt-1 min-h-36 resize-y" /></label>
}

export default function SettingsPanel() {
  const [settings, setSettings] = useState<AdminStoreSettings>(structuredClone(DEFAULT_SETTINGS))
  const [rate, setRate] = useState('0.00')
  const [freeThreshold, setFreeThreshold] = useState('')
  const [taxPercent, setTaxPercent] = useState('0')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void Promise.resolve().then(async () => {
      try {
        const current = await adminApi.getSettings()
        if (!active) return
        const next = {
          shipping: { ...DEFAULT_SETTINGS.shipping, ...current.shipping },
          tax: { ...DEFAULT_SETTINGS.tax, ...current.tax },
          contact: { ...DEFAULT_SETTINGS.contact, ...current.contact },
          policies: { ...DEFAULT_SETTINGS.policies, ...current.policies },
        }
        setSettings(next)
        setRate(formatPaiseInput(next.shipping.flatRatePaise))
        setFreeThreshold(formatPaiseInput(next.shipping.freeShippingThresholdPaise))
        setTaxPercent((next.tax.rateBasisPoints / 100).toFixed(2).replace(/\.00$/, ''))
      } catch (cause) {
        if (active) setError(cause instanceof AdminApiError ? cause.message : 'Store settings could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    })
    return () => { active = false }
  }, [])

  function update<K extends keyof AdminStoreSettings>(key: K, patch: Partial<AdminStoreSettings[K]>) {
    setSettings((current) => ({ ...current, [key]: { ...current[key], ...patch } }))
  }

  async function save(key: keyof AdminStoreSettings, value: AdminStoreSettings[keyof AdminStoreSettings]) {
    setSaving(key)
    setError(null)
    setNotice(null)
    try {
      await adminApi.saveSetting(key, value as never)
      setNotice(`${key[0]?.toUpperCase()}${key.slice(1)} settings saved.`)
    } catch (cause) {
      setError(cause instanceof AdminApiError || cause instanceof TypeError ? cause.message : 'Settings could not be saved.')
    } finally {
      setSaving(null)
    }
  }

  function submitShipping(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const flatRatePaise = parsePaiseInput(rate)
      const freeShippingThresholdPaise = parsePaiseInput(freeThreshold)
      if (flatRatePaise === null) throw new TypeError('Enter the flat shipping rate in rupees.')
      const allowedPostalCodes = settings.shipping.allowedPostalCodes
      void save('shipping', { ...settings.shipping, flatRatePaise, freeShippingThresholdPaise, allowedPostalCodes })
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Shipping settings are invalid.') }
  }

  function submitTax(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!/^(?:\d{1,3})(?:\.\d{1,2})?$/.test(taxPercent)) {
      setError('Enter a valid tax percentage.')
      return
    }
    const basisPoints = Number(taxPercent) * 100
    if (!Number.isSafeInteger(basisPoints) || basisPoints > 10_000) {
      setError('Tax rate must be between 0% and 100%.')
      return
    }
    void save('tax', { ...settings.tax, rateBasisPoints: basisPoints })
  }

  function submitContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save('contact', settings.contact)
  }

  function submitPolicies(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save('policies', settings.policies)
  }

  const postalText = settings.shipping.allowedPostalCodes.join('\n')
  if (loading) return <p className="border border-border bg-white p-5 text-sm text-muted" role="status">Loading store settings…</p>

  return <section className="space-y-5">
    <div><h2 className="m-0 font-serif text-2xl">Store settings</h2><p className="mb-0 mt-1 text-sm text-muted">Configure checkout delivery, tax display, customer contact details, and policies.</p></div>
    {(error || notice) && <p className={`m-0 border px-4 py-3 text-sm ${error ? 'border-red-300 bg-red-50 text-red-900' : 'border-border bg-beige text-ink'}`} role={error ? 'alert' : 'status'}>{error ?? notice}</p>}
    <form onSubmit={submitShipping} className="space-y-4 border border-border bg-white p-4 sm:p-6">
      <div><h3 className="m-0 font-serif text-xl">Shipping and delivery</h3><p className="mb-0 mt-1 text-xs text-muted">Orders are currently limited to India. Leave PIN codes empty to serve all valid Indian PIN codes.</p></div>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={settings.shipping.enabled} onChange={(event) => update('shipping', { enabled: event.target.checked })} />Accept deliveries</label>
      <div className="grid gap-4 sm:grid-cols-2"><TextInput label="Flat shipping rate (₹)" type="number" min="0" step="0.01" value={rate} onChange={setRate} /><TextInput label="Free shipping threshold (₹, optional)" type="number" min="0" step="0.01" value={freeThreshold} onChange={setFreeThreshold} /></div>
      <label className="block text-xs font-medium">Allowed Indian PIN codes (one per line, optional)<textarea value={postalText} maxLength={3500} onChange={(event) => update('shipping', { allowedPostalCodes: event.target.value.split(/[\s,]+/).map((code) => code.trim()).filter(Boolean) })} className="admin-input mt-1 min-h-24 resize-y" placeholder="560001&#10;110001" /></label>
      <button type="submit" disabled={saving === 'shipping'} className="admin-primary-button min-h-11">{saving === 'shipping' ? 'Saving…' : 'Save shipping settings'}</button>
    </form>
    <form onSubmit={submitTax} className="space-y-4 border border-border bg-white p-4 sm:p-6">
      <div><h3 className="m-0 font-serif text-xl">Tax display</h3><p className="mb-0 mt-1 text-xs text-muted">Product prices currently display tax-inclusive by default. Confirm applicable tax with your accountant before enabling a rate.</p></div>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={settings.tax.inclusive} onChange={(event) => update('tax', { inclusive: event.target.checked })} />Prices are tax-inclusive</label>
      <TextInput label="Tax rate (%)" type="number" min="0" max="100" step="0.01" value={taxPercent} onChange={setTaxPercent} />
      <button type="submit" disabled={saving === 'tax'} className="admin-primary-button min-h-11">{saving === 'tax' ? 'Saving…' : 'Save tax settings'}</button>
    </form>
    <form onSubmit={submitContact} className="space-y-4 border border-border bg-white p-4 sm:p-6">
      <div><h3 className="m-0 font-serif text-xl">Customer contact</h3><p className="mb-0 mt-1 text-xs text-muted">These details are shown where the storefront and customer care flows reference them.</p></div>
      <div className="grid gap-4 sm:grid-cols-2"><TextInput label="Contact email" type="email" maxLength={320} value={settings.contact.email} onChange={(email) => update('contact', { email })} /><TextInput label="Phone" type="tel" maxLength={24} value={settings.contact.phone} onChange={(phone) => update('contact', { phone })} /><TextInput label="WhatsApp phone or wa.me link" maxLength={80} value={settings.contact.whatsapp} onChange={(whatsapp) => update('contact', { whatsapp })} /></div>
      <button type="submit" disabled={saving === 'contact'} className="admin-primary-button min-h-11">{saving === 'contact' ? 'Saving…' : 'Save contact details'}</button>
    </form>
    <form onSubmit={submitPolicies} className="space-y-4 border border-border bg-white p-4 sm:p-6">
      <div><h3 className="m-0 font-serif text-xl">Store policies</h3><p className="mb-0 mt-1 text-xs text-muted">Keep these accurate for your business and applicable consumer-protection requirements.</p></div>
      <div className="grid gap-4 lg:grid-cols-2"><TextArea label="Shipping policy" value={settings.policies.shipping} onChange={(shipping) => update('policies', { shipping })} /><TextArea label="Returns and refunds" value={settings.policies.returns} onChange={(returns) => update('policies', { returns })} /><TextArea label="Privacy policy" value={settings.policies.privacy} onChange={(privacy) => update('policies', { privacy })} /><TextArea label="Terms and conditions" value={settings.policies.terms} onChange={(terms) => update('policies', { terms })} /></div>
      <button type="submit" disabled={saving === 'policies'} className="admin-primary-button min-h-11">{saving === 'policies' ? 'Saving…' : 'Save policies'}</button>
    </form>
  </section>
}
