import { useEffect, useState, type FormEvent } from 'react'
import type { StorefrontMedia } from '../types/commerce'
import type { StoreProductCategory } from '../types/commerce'
import type { AdminPageInfo, AdminProductDetails } from './adminTypes'
import { AdminApiError, adminApi } from './adminApi'
import MediaPicker from './MediaPicker'
import { formatPaiseInput, formatVariantOptions, parsePaiseInput, parseVariantOptions } from './productDraft'
import {
  addProductGalleryImage,
  chooseProductGalleryCover,
  MAX_PRODUCT_GALLERY_IMAGES,
  moveProductGalleryImage,
  removeProductGalleryImage,
  updateProductGalleryAltText,
} from './productGalleryDraft'

interface VariantDraft {
  id?: string
  title: string
  sku: string
  price: string
  compareAt: string
  stock: string
  options: string
  isActive: boolean
  reservedQuantity: number
}

interface ProductDraft {
  id?: string
  handle: string
  title: string
  category: StoreProductCategory
  subtitle: string
  badge: string
  description: string
  vendor: string
  status: 'draft' | 'published' | 'archived'
  images: StorefrontMedia[]
  featured: boolean
  burnTime: string
  material: string
  scentNotes: string
  variants: VariantDraft[]
}

const EMPTY_VARIANT: VariantDraft = {
  title: 'Standard', sku: '', price: '', compareAt: '', stock: '0', options: '', isActive: true, reservedQuantity: 0,
}

const EMPTY_PRODUCT: ProductDraft = {
  handle: '', title: '', category: 'candles', subtitle: '', badge: '', description: '', vendor: 'Mausam Artwork',
  status: 'draft', images: [], featured: false, burnTime: '', material: '', scentNotes: '', variants: [{ ...EMPTY_VARIANT }],
}

const EMPTY_PAGE: AdminPageInfo = { hasNextPage: false, endCursor: null }

function fromProduct(product: AdminProductDetails): ProductDraft {
  return {
    id: product.id,
    handle: product.handle,
    title: product.title,
    category: product.category,
    subtitle: product.subtitle,
    badge: product.badge ?? '',
    description: product.description,
    vendor: product.vendor,
    status: product.status,
    images: product.images.map((image) => ({ id: image.mediaId, url: image.url, altText: image.altText })),
    featured: product.featured,
    burnTime: product.specs.burnTime ?? '',
    material: product.specs.material ?? '',
    scentNotes: product.specs.scentNotes ?? '',
    variants: product.variants.map((variant) => ({
      id: variant.id,
      title: variant.title,
      sku: variant.sku ?? '',
      price: formatPaiseInput(variant.pricePaise),
      compareAt: formatPaiseInput(variant.compareAtPaise),
      stock: String(variant.stockQuantity),
      options: formatVariantOptions(variant.options),
      isActive: variant.isActive,
      reservedQuantity: variant.reservedQuantity,
    })),
  }
}

function Field({
  label,
  value,
  onChange,
  maxLength,
  multiline = false,
  type = 'text',
  ...inputProps
}: {
  label: string
  value: string
  onChange: (value: string) => void
  maxLength?: number
  multiline?: boolean
  type?: string
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  return <label className="block min-w-0 text-xs font-medium text-ink">
    {label}
    {multiline
      ? <textarea value={value} maxLength={maxLength} onChange={(event) => onChange(event.target.value)} className="admin-input mt-1 min-h-28 resize-y" />
      : <input {...inputProps} type={type} value={value} maxLength={maxLength} onChange={(event) => onChange(event.target.value)} className="admin-input mt-1" />}
  </label>
}

export default function ProductsPanel() {
  const [products, setProducts] = useState<AdminProductDetails[]>([])
  const [pageInfo, setPageInfo] = useState(EMPTY_PAGE)
  const [draft, setDraft] = useState<ProductDraft>({ ...EMPTY_PRODUCT, variants: [{ ...EMPTY_VARIANT }] })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function loadProducts(after?: string | null) {
    setLoading(true)
    setError(null)
    try {
      const result = await adminApi.getManagedProducts(after)
      setProducts((current) => after ? [...current, ...result.products] : result.products)
      setPageInfo(result.pageInfo)
    } catch (cause) {
      setError(cause instanceof AdminApiError ? cause.message : 'Products could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void Promise.resolve().then(() => loadProducts()) }, [])

  async function editProduct(product: AdminProductDetails) {
    setError(null)
    setNotice(null)
    try {
      setDraft(fromProduct(await adminApi.getManagedProduct(product.id)))
    } catch (cause) {
      setError(cause instanceof AdminApiError ? cause.message : 'Product details could not be loaded.')
    }
  }

  function newProduct() {
    setDraft({ ...EMPTY_PRODUCT, variants: [{ ...EMPTY_VARIANT }] })
    setError(null)
    setNotice(null)
  }

  function updateVariant(index: number, change: Partial<VariantDraft>) {
    setDraft((current) => ({
      ...current,
      variants: current.variants.map((variant, variantIndex) => variantIndex === index ? { ...variant, ...change } : variant),
    }))
  }

  function addGalleryImage(image: StorefrontMedia | null) {
    if (!image) return
    try {
      const images = addProductGalleryImage(draft.images, image)
      setDraft((current) => ({ ...current, images }))
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This image could not be added.')
    }
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const variants = draft.variants.map((variant) => {
        const pricePaise = parsePaiseInput(variant.price)
        const compareAtPaise = parsePaiseInput(variant.compareAt)
        const stockQuantity = Number(variant.stock)
        if (pricePaise === null || !Number.isSafeInteger(stockQuantity) || stockQuantity < variant.reservedQuantity) {
          throw new TypeError('Enter a valid price and stock amount. Stock cannot be lower than the quantity reserved in checkout.')
        }
        return {
          ...(variant.id ? { id: variant.id } : {}),
          title: variant.title,
          sku: variant.sku.trim() || null,
          pricePaise,
          compareAtPaise,
          stockQuantity,
          options: parseVariantOptions(variant.options),
          isActive: variant.isActive,
        }
      })
      const input = {
        handle: draft.handle,
        title: draft.title,
        category: draft.category,
        subtitle: draft.subtitle,
        badge: draft.badge.trim() || null,
        description: draft.description,
        vendor: draft.vendor,
        status: draft.status,
        mediaId: draft.images[0]?.id ?? null,
        imageUrl: draft.images[0]?.url ?? null,
        imageAlt: draft.images[0]?.altText ?? null,
        images: draft.images.map((image) => ({ mediaId: image.id, altText: image.altText ?? '' })),
        specs: { burnTime: draft.burnTime, material: draft.material, scentNotes: draft.scentNotes },
        featured: draft.featured,
        variants,
      }
      const saved = await adminApi.saveProduct(input, draft.id)
      setDraft(fromProduct(saved))
      setNotice(`“${saved.title}” saved as ${saved.status}.`)
      await loadProducts()
    } catch (cause) {
      setError(cause instanceof AdminApiError || cause instanceof TypeError ? cause.message : 'Product could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="m-0 font-serif text-2xl">Products and variants</h2><p className="mb-0 mt-1 text-sm text-muted">Edit catalogue details, INR prices, availability, inventory, and product images.</p></div>
      <button type="button" onClick={newProduct} className="admin-primary-button min-h-11">Add product</button>
    </div>
    {(error || notice) && <p className={`m-0 border px-4 py-3 text-sm ${error ? 'border-red-300 bg-red-50 text-red-900' : 'border-border bg-beige text-ink'}`} role={error ? 'alert' : 'status'}>{error ?? notice}</p>}
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(260px,0.75fr)_minmax(0,1.8fr)]">
      <section className="min-w-0 rounded-xl border border-border bg-white p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-2"><h3 className="m-0 text-sm font-semibold">Catalogue</h3><span className="text-xs text-muted">{products.length} loaded</span></div>
        {loading && <p className="text-sm text-muted" role="status">Loading products…</p>}
        {!loading && products.length === 0 && <p className="text-sm text-muted">No products found.</p>}
        <ul className="m-0 max-h-[70vh] list-none space-y-2 overflow-y-auto p-0">
          {products.map((product) => <li key={product.id}>
            <button type="button" onClick={() => void editProduct(product)} className={`flex min-h-[72px] w-full items-center gap-3 border p-2 text-left ${draft.id === product.id ? 'border-ink bg-cream' : 'border-border bg-white hover:bg-cream'}`}>
              {product.imageUrl ? <img src={product.imageUrl} alt="" className="h-12 w-12 shrink-0 object-cover" /> : <span className="h-12 w-12 shrink-0 bg-beige" />}
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{product.title}</span><span className="mt-1 block text-[10px] uppercase tracking-[0.1em] text-muted">{product.status} · {product.variants.filter((variant) => variant.isActive).length} variants</span></span>
              <span aria-hidden="true" className="text-muted">›</span>
            </button>
          </li>)}
        </ul>
        {pageInfo.hasNextPage && <button type="button" onClick={() => void loadProducts(pageInfo.endCursor)} disabled={loading} className="admin-secondary-button mt-4 min-h-11 w-full">Load more products</button>}
      </section>

      <form onSubmit={(event) => void saveProduct(event)} className="min-w-0 space-y-5 rounded-xl border border-border bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4"><div><p className="m-0 text-[10px] uppercase tracking-[0.16em] text-gold">{draft.id ? 'Edit product' : 'New product'}</p><h3 className="mb-0 mt-1 font-serif text-2xl">{draft.title || 'Product details'}</h3></div><label className="text-xs font-medium">Visibility<select value={draft.status} onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value as ProductDraft['status'] }))} className="admin-input mt-1 min-h-11"><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select></label></div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Product title" value={draft.title} maxLength={240} onChange={(title) => setDraft((current) => ({ ...current, title }))} required />
          <Field label="URL handle" value={draft.handle} maxLength={180} onChange={(handle) => setDraft((current) => ({ ...current, handle }))} placeholder="Generated from title when blank" />
          <label className="block text-xs font-medium">Category<select value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value as ProductDraft['category'] }))} className="admin-input mt-1 min-h-11"><option value="candles">Candles</option><option value="bouquets">Bouquets</option><option value="diffusers">Diffusers</option><option value="home-decor">Home decor</option></select></label>
          <Field label="Vendor" value={draft.vendor} maxLength={160} onChange={(vendor) => setDraft((current) => ({ ...current, vendor }))} required />
          <Field label="Short subtitle" value={draft.subtitle} maxLength={300} onChange={(subtitle) => setDraft((current) => ({ ...current, subtitle }))} />
          <Field label="Badge" value={draft.badge} maxLength={120} onChange={(badge) => setDraft((current) => ({ ...current, badge }))} placeholder="Optional" />
          <div className="sm:col-span-2"><Field label="Description" value={draft.description} maxLength={8000} multiline onChange={(description) => setDraft((current) => ({ ...current, description }))} /></div>
          <fieldset className="space-y-3 border-t border-border pt-4 sm:col-span-2">
            <legend className="px-1 text-sm font-semibold">Product gallery ({draft.images.length}/{MAX_PRODUCT_GALLERY_IMAGES})</legend>
            <p className="m-0 text-xs text-muted">The first image is the product cover. Arrange images in the order customers will see them.</p>
            {draft.images.length === 0 && <p className="rounded-lg border border-dashed border-border bg-beige px-3 py-5 text-center text-sm text-muted">No product images selected.</p>}
            <ol className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2">
              {draft.images.map((image, index) => <li key={image.id} className="min-w-0 overflow-hidden rounded-lg border border-border bg-cream">
                <div className="flex items-start gap-3 p-2.5">
                  <img src={image.url} alt={image.altText ?? ''} loading="lazy" className="h-20 w-20 shrink-0 rounded-md border border-border object-cover" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="m-0 text-xs font-semibold">Image {index + 1}{index === 0 ? ' · Cover' : ''}</p>
                    <label className="block text-[11px] font-medium text-muted">Image description
                      <input aria-label={`Alt text for image ${index + 1}`} value={image.altText ?? ''} maxLength={300}
                        onChange={(event) => setDraft((current) => ({ ...current, images: updateProductGalleryAltText(current.images, image.id, event.target.value) }))}
                        className="admin-input mt-1 min-h-10 text-xs" />
                    </label>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                      {index > 0 && <button type="button" onClick={() => setDraft((current) => ({ ...current, images: moveProductGalleryImage(current.images, index, index - 1) }))} className="min-h-9 text-ink underline underline-offset-4">Move up</button>}
                      {index < draft.images.length - 1 && <button type="button" onClick={() => setDraft((current) => ({ ...current, images: moveProductGalleryImage(current.images, index, index + 1) }))} className="min-h-9 text-ink underline underline-offset-4">Move down</button>}
                      {index > 0 && <button type="button" onClick={() => setDraft((current) => ({ ...current, images: chooseProductGalleryCover(current.images, image.id) }))} className="min-h-9 text-ink underline underline-offset-4">Make cover</button>}
                      <button type="button" onClick={() => setDraft((current) => ({ ...current, images: removeProductGalleryImage(current.images, image.id) }))} className="min-h-9 text-muted underline underline-offset-4">Remove</button>
                    </div>
                  </div>
                </div>
              </li>)}
            </ol>
            <MediaPicker label="Add image to gallery" value={null} onChange={addGalleryImage}
              protectedMediaIds={draft.images.map((image) => image.id)} showCurrentSelection={false}
              disabled={draft.images.length >= MAX_PRODUCT_GALLERY_IMAGES} />
          </fieldset>
        </div>

        <fieldset className="grid gap-4 border-t border-border pt-5 sm:grid-cols-3"><legend className="px-1 text-sm font-semibold">Product specifications</legend>
          <Field label="Burn time" value={draft.burnTime} maxLength={180} onChange={(burnTime) => setDraft((current) => ({ ...current, burnTime }))} />
          <Field label="Material" value={draft.material} maxLength={180} onChange={(material) => setDraft((current) => ({ ...current, material }))} />
          <Field label="Scent notes" value={draft.scentNotes} maxLength={180} onChange={(scentNotes) => setDraft((current) => ({ ...current, scentNotes }))} />
        </fieldset>

        <fieldset className="space-y-4 border-t border-border pt-5"><legend className="px-1 text-sm font-semibold">Variants, prices, and stock</legend>
          {draft.variants.map((variant, index) => <article key={variant.id ?? `new-${index}`} className="space-y-4 border border-border bg-cream p-3 sm:p-4">
            <div className="flex items-center justify-between gap-3"><h4 className="m-0 text-sm font-semibold">Variant {index + 1}</h4><button type="button" disabled={draft.variants.length <= 1} onClick={() => setDraft((current) => ({ ...current, variants: current.variants.filter((_, variantIndex) => variantIndex !== index) }))} className="min-h-10 px-2 text-xs text-muted underline underline-offset-4 disabled:opacity-40">Remove variant</button></div>
            {variant.reservedQuantity > 0 && <p className="m-0 text-xs text-muted">{variant.reservedQuantity} unit(s) are reserved in active checkouts and cannot be reduced below this amount.</p>}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Variant name" value={variant.title} maxLength={180} onChange={(title) => updateVariant(index, { title })} required />
              <Field label="SKU" value={variant.sku} maxLength={100} onChange={(sku) => updateVariant(index, { sku })} />
              <Field label="Options (Size=Small; Scent=Rose)" value={variant.options} maxLength={1000} onChange={(options) => updateVariant(index, { options })} />
              <Field label="Price (₹)" value={variant.price} onChange={(price) => updateVariant(index, { price })} type="number" min="0" step="0.01" required />
              <Field label="Compare-at price (₹)" value={variant.compareAt} onChange={(compareAt) => updateVariant(index, { compareAt })} type="number" min="0" step="0.01" />
              <Field label="Stock quantity" value={variant.stock} onChange={(stock) => updateVariant(index, { stock })} type="number" min={variant.reservedQuantity} step="1" required />
            </div>
            <label className="flex min-h-10 items-center gap-2 text-xs"><input type="checkbox" checked={variant.isActive} onChange={(event) => updateVariant(index, { isActive: event.target.checked })} />Variant is available for sale</label>
          </article>)}
          <button type="button" onClick={() => setDraft((current) => ({ ...current, variants: [...current.variants, { ...EMPTY_VARIANT, title: `Variant ${current.variants.length + 1}` }] }))} disabled={draft.variants.length >= 20} className="admin-secondary-button min-h-11">Add variant</button>
        </fieldset>

        <label className="flex min-h-11 items-center gap-2 border-t border-border pt-4 text-sm"><input type="checkbox" checked={draft.featured} onChange={(event) => setDraft((current) => ({ ...current, featured: event.target.checked }))} />Show in the homepage featured row <span className="text-xs text-muted">(draft and archived products stay hidden until published)</span></label>
        <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4"><button type="button" onClick={newProduct} className="admin-secondary-button min-h-11">Clear form</button><button type="submit" disabled={saving} className="admin-primary-button min-h-11 min-w-36">{saving ? 'Saving…' : 'Save product'}</button></div>
      </form>
    </div>
  </div>
}
