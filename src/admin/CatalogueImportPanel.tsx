import { useCallback, useEffect, useRef, useState } from 'react'
import { adminApi, type CatalogueImportAvailableInfo, type CatalogueImportInfo, type CatalogueImportProduct } from './adminApi'
import {
  collectCatalogueDirectoryFiles,
  normalizeDirectoryInputFiles,
  type CatalogueDirectoryFile,
  type DirectoryHandleLike,
} from './catalogueDirectoryPicker'

type BusyAction = 'loading' | 'starting' | 'uploading' | 'dry-run' | 'applying' | 'cleanup' | null
type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options: { id: string; mode: 'read' }) => Promise<DirectoryHandleLike>
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'The catalogue import could not be completed. Please try again.'
}

function productStatus(product: CatalogueImportProduct, info: CatalogueImportAvailableInfo): string {
  if (info.appliedSourceKeys.includes(product.sourceKey)) return 'Imported as draft'
  if (info.dryRunSourceKeys.includes(product.sourceKey)) return 'Dry run passed'
  return 'Waiting for dry run'
}

export default function CatalogueImportPanel() {
  const [info, setInfo] = useState<CatalogueImportInfo | null>(null)
  const [busy, setBusy] = useState<BusyAction>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [progress, setProgress] = useState('')
  const [recentIssues, setRecentIssues] = useState<string[]>([])
  const directoryInput = useRef<HTMLInputElement>(null)

  const reloadInfo = useCallback(async (showLoading: boolean) => {
    if (showLoading) setBusy('loading')
    try {
      setInfo(await adminApi.getCatalogueImport())
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      if (showLoading) setBusy(null)
    }
  }, [])

  const refresh = useCallback(() => reloadInfo(true), [reloadInfo])
  const syncInfo = useCallback(() => reloadInfo(false), [reloadInfo])

  useEffect(() => {
    void Promise.resolve().then(() => syncInfo())
  }, [syncInfo])

  useEffect(() => {
    directoryInput.current?.setAttribute('webkitdirectory', '')
    directoryInput.current?.setAttribute('directory', '')
  }, [])

  async function startImport() {
    setBusy('starting')
    setError(null)
    setNotice(null)
    try {
      await adminApi.startCatalogueImport()
      setNotice('Secure import workspace ready. Select your local Products folder to stage the reviewed photos.')
      await refresh()
    } catch (cause) {
      setError(errorMessage(cause))
      setBusy(null)
    }
  }

  async function chooseProductsFolder() {
    if (!info || info.disabled || !info.started) return
    setError(null)
    setNotice(null)

    const picker = (window as DirectoryPickerWindow).showDirectoryPicker
    if (typeof picker !== 'function') {
      const input = directoryInput.current
      if (!input) return
      input.setAttribute('webkitdirectory', '')
      input.setAttribute('directory', '')
      input.click()
      return
    }

    setBusy('starting')
    try {
      const root = await picker.call(window, { id: 'mausam-artwork-products', mode: 'read' })
      const selected = await collectCatalogueDirectoryFiles(root, info.images.map((image) => image.relativePath))
      await uploadFolder(selected)
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') {
        setBusy(null)
        return
      }
      setError(errorMessage(cause))
      setBusy(null)
    }
  }

  async function uploadFolder(files: CatalogueDirectoryFile[]) {
    if (!info || info.disabled || !info.started) return
    setBusy('uploading')
    setError(null)
    setNotice(null)
    setRecentIssues([])
    try {
      const staged = new Set(info.stagedImagePaths)
      const missing = info.images.map((image) => image.relativePath).filter((relativePath) => !staged.has(relativePath))
      const selectedFiles = new Map(files.map((item) => [item.relativePath, item.file]))
      const matches = missing.map((relativePath) => ({ relativePath, file: selectedFiles.get(relativePath) ?? null }))
      const unmatched = matches.filter((match) => !match.file)
      if (unmatched.length) {
        throw new Error(`Could not match ${unmatched.length} reviewed image(s). Select the Products folder itself, not its parent or a ZIP.`)
      }
      const uploadable = matches as Array<{ relativePath: string; file: File }>
      for (let index = 0; index < uploadable.length; index += 1) {
        const item = uploadable[index]
        if (!item) continue
        setProgress(`Uploading reviewed photo ${index + 1} of ${uploadable.length}…`)
        await adminApi.uploadCatalogueSource(item.relativePath, item.file)
      }
      setNotice(`All ${info.totalImages} reviewed photos are staged. No products have been changed yet.`)
      await refresh()
    } catch (cause) {
      setError(errorMessage(cause))
      await refresh()
    } finally {
      setProgress('')
      setBusy(null)
    }
  }

  async function dryRunAll() {
    if (!info || info.disabled) return
    setBusy('dry-run')
    setError(null)
    setNotice(null)
    setRecentIssues([])
    const pending = info.products.filter((product) => !info.dryRunSourceKeys.includes(product.sourceKey))
    const issues: string[] = []
    try {
      for (let index = 0; index < pending.length; index += 1) {
        const product = pending[index]
        if (!product) continue
        setProgress(`Checking ${product.title} (${index + 1} of ${pending.length})…`)
        const result = await adminApi.dryRunCatalogueProduct(product.sourceKey)
        if (!result.readyToApply) {
          issues.push(...result.report.issues.map((issue) => `${product.title}: ${issue.message}`))
          setRecentIssues([...issues])
        }
        await syncInfo()
        if (!result.readyToApply) throw new Error(`Dry run did not pass for ${product.title}. Review the issue below and retry.`)
      }
      setNotice(pending.length ? `Dry run passed for ${pending.length} product(s). No catalogue rows or image derivatives were written.` : 'Every product already has a successful dry run.')
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setProgress('')
      setBusy(null)
      await syncInfo()
    }
  }

  async function applyAll() {
    if (!info || info.disabled) return
    const pending = info.products.filter((product) => !info.appliedSourceKeys.includes(product.sourceKey))
    if (!window.confirm(`Apply ${pending.length} remaining products to database “${info.databaseName}”? Products will be created as drafts with zero stock and will not be published.`)) return
    setBusy('applying')
    setError(null)
    setNotice(null)
    setRecentIssues([])
    try {
      for (let index = 0; index < pending.length; index += 1) {
        const product = pending[index]
        if (!product) continue
        setProgress(`Applying ${product.title} (${index + 1} of ${pending.length})…`)
        const result = await adminApi.applyCatalogueProduct(product.sourceKey, info.databaseName, info.targetFingerprint)
        if (!result.completed) {
          setRecentIssues(result.report.issues.map((issue) => `${product.title}: ${issue.message}`))
          throw new Error(`Import stopped at ${product.title}. Completed products are safe; retrying resumes without duplicating them.`)
        }
        await syncInfo()
      }
      setNotice(pending.length ? `Import complete: ${pending.length} product(s) applied. Products remain drafts with zero stock.` : 'Every catalogue product is already applied.')
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setProgress('')
      setBusy(null)
      await syncInfo()
    }
  }

  async function cleanStagedPhotos() {
    if (!window.confirm('Delete the temporary original source-photo copies from Hostinger uploads? Imported optimized product images will remain.')) return
    setBusy('cleanup')
    setError(null)
    setNotice(null)
    try {
      await adminApi.cleanupCatalogueImport()
      setNotice('Temporary source photos cleared. Imported product images are unchanged.')
      await syncInfo()
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(null)
    }
  }

  const availableInfo = info && !info.disabled ? info : null
  const stagedCount = availableInfo?.stagedImagePaths.length ?? 0
  const allPhotosStaged = Boolean(availableInfo && stagedCount === availableInfo.totalImages && !availableInfo.sourceCleaned)
  const allDryRunsPassed = Boolean(availableInfo && availableInfo.products.length > 0 && availableInfo.products.every((product) => availableInfo.dryRunSourceKeys.includes(product.sourceKey)))
  const allApplied = Boolean(availableInfo && availableInfo.products.length > 0 && availableInfo.products.every((product) => availableInfo.appliedSourceKeys.includes(product.sourceKey)))
  const isBusy = busy !== null

  return <section className="mb-8 rounded-2xl border border-border bg-white p-4 sm:p-6" aria-labelledby="catalogue-import-title">
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="catalogue-import-title" className="m-0 text-xl font-medium text-ink">Catalogue import</h2>
        <p
          role={info?.disabled ? 'status' : undefined}
          className={`mb-0 mt-2 max-w-3xl text-sm leading-6 ${info?.disabled ? 'rounded-lg border border-border bg-cream p-3 text-ink' : 'text-muted'}`}
        >
          {info?.disabled
            ? info.reason
            : <>Import the reviewed catalogue through this server’s database connection. {info?.totalProducts ?? 24} products, {info?.totalVariants ?? 39} variants; all stay unpublished drafts with zero stock.</>}
        </p>
      </div>
      <button type="button" onClick={() => void refresh()} disabled={isBusy} className="admin-secondary-button min-h-10 px-3">Refresh status</button>
    </div>

    {error && <p role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">{error}</p>}
    {notice && <p role="status" className="mb-4 rounded-lg border border-border bg-cream px-3 py-2 text-sm text-ink">{notice}</p>}
    {progress && <p role="status" aria-live="polite" className="mb-4 text-sm text-muted">{progress}</p>}
    {recentIssues.length > 0 && <ul className="mb-4 list-disc space-y-1 pl-5 text-sm text-red-900" role="alert">{recentIssues.map((issue, index) => <li key={`${index}-${issue}`}>{issue}</li>)}</ul>}

    {(busy === 'loading' || (!info && !error)) && <p role="status" className="text-sm text-muted">Checking the import status…</p>}
    {info && !info.disabled && <>
      <div className="mb-5 grid gap-2 text-sm sm:grid-cols-3">
        <p className="m-0 rounded-lg bg-cream p-3"><span className="block text-xs text-muted">Connected database</span><strong className="break-all font-medium text-ink">{info.databaseName}</strong></p>
        <p className="m-0 rounded-lg bg-cream p-3"><span className="block text-xs text-muted">Reviewed photos staged</span><strong className="font-medium text-ink">{stagedCount} / {info.totalImages}</strong></p>
        <p className="m-0 rounded-lg bg-cream p-3"><span className="block text-xs text-muted">Products applied</span><strong className="font-medium text-ink">{info.appliedSourceKeys.length} / {info.totalProducts}</strong></p>
      </div>

      {!info.started && <button type="button" onClick={() => void startImport()} disabled={isBusy} className="admin-primary-button min-h-11">Start secure import</button>}
      {info.started && !allPhotosStaged && !info.sourceCleaned && <div className="mb-5">
        <input ref={directoryInput} type="file" multiple className="sr-only" aria-label="Choose the Products folder" onChange={(event) => {
          const files = normalizeDirectoryInputFiles(
            Array.from(event.currentTarget.files ?? []),
            info.images.map((image) => image.relativePath),
          )
          event.currentTarget.value = ''
          void uploadFolder(files)
        }} />
        <button type="button" onClick={() => void chooseProductsFolder()} disabled={isBusy} className="admin-primary-button min-h-11">{stagedCount ? 'Continue staging photos' : 'Select Products folder'}</button>
        <p className="mb-0 mt-2 text-xs leading-5 text-muted">Choose the local <code>Products</code> folder itself. Only the {info.totalImages} reviewed photos are uploaded; other files are ignored. Each file is hash-verified before staging.</p>
      </div>}

      {allPhotosStaged && !allDryRunsPassed && <button type="button" onClick={() => void dryRunAll()} disabled={isBusy} className="admin-secondary-button min-h-11">{busy === 'dry-run' ? 'Running read-only dry runs…' : 'Run dry run for remaining products'}</button>}
      {allDryRunsPassed && !allApplied && <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
        <p className="mb-3 mt-0 text-sm leading-6 text-amber-950">Dry run passed. Applying will create database rows and optimized image files. The target below is bound into the confirmation: <strong>{info.databaseName}</strong>.</p>
        <button type="button" onClick={() => void applyAll()} disabled={isBusy || info.sourceCleaned} className="admin-primary-button min-h-11">{busy === 'applying' ? 'Applying products…' : `Apply ${info.totalProducts - info.appliedSourceKeys.length} remaining drafts`}</button>
      </div>}
      {allApplied && !info.sourceCleaned && <div className="rounded-xl border border-border bg-cream p-4">
        <p className="mb-3 mt-0 text-sm leading-6 text-ink">All products are imported. Clear the staged originals when you are ready; optimized product images will remain available to the storefront.</p>
        <button type="button" onClick={() => void cleanStagedPhotos()} disabled={isBusy} className="admin-secondary-button min-h-11">{busy === 'cleanup' ? 'Clearing staged photos…' : 'Clear staged source photos'}</button>
      </div>}
      {info.sourceCleaned && <p className="rounded-lg border border-border bg-cream px-3 py-2 text-sm text-ink" role="status">Import complete; temporary source photos have been cleared.</p>}

      <details className="mt-5">
        <summary className="min-h-10 cursor-pointer py-2 text-sm font-medium text-ink">Product-by-product status</summary>
        <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
          {info.products.map((product) => <li key={product.sourceKey} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
            <span className="min-w-0 truncate text-ink">{product.title}</span>
            <span className="shrink-0 text-xs text-muted">{productStatus(product, info)}</span>
          </li>)}
        </ul>
      </details>
    </>}
  </section>
}
