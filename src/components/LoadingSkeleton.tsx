type SkeletonKind = 'page' | 'home' | 'product' | 'cards' | 'text' | 'search'

export default function LoadingSkeleton({ kind = 'page', label = 'Loading content' }: { kind?: SkeletonKind; label?: string }) {
  const block = 'rounded-sm bg-[#eae5dd]'
  return <div role="status" aria-label={label} className={kind === 'search' ? 'py-4' : kind === 'cards' ? 'px-4 py-4 sm:px-6 lg:px-10' : 'mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10'}>
    <span className="sr-only">{label}</span>
    {kind === 'search' ? <div aria-hidden="true" className="space-y-3">{[0, 1, 2].map((item) => <div key={item} className="flex items-center gap-3"><div className={`${block} h-12 w-12`} /><div className="flex-1 space-y-2"><div className={`${block} h-3 w-2/3`} /><div className={`${block} h-2 w-1/3`} /></div></div>)}</div>
      : kind === 'cards' ? <div aria-hidden="true" className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((item) => <div key={item} className="space-y-3"><div className={`${block} aspect-[4/5]`} /><div className={`${block} h-4 w-4/5`} /><div className={`${block} h-3 w-1/3`} /></div>)}</div>
      : kind === 'product' ? <div aria-hidden="true" className="grid gap-8 md:grid-cols-2"><div className={`${block} aspect-[4/5] max-h-[640px]`} /><div className="space-y-5 pt-4"><div className={`${block} h-3 w-1/4`} /><div className={`${block} h-10 w-3/4`} /><div className={`${block} h-4 w-1/3`} /><div className={`${block} h-24 w-full`} /><div className={`${block} h-12 w-full`} /></div></div>
      : kind === 'text' ? <div aria-hidden="true" className="space-y-4"><div className={`${block} h-8 w-1/2`} />{[0, 1, 2, 3, 4].map((item) => <div key={item} className={`${block} h-4 ${item === 4 ? 'w-2/3' : 'w-full'}`} />)}</div>
      : <div aria-hidden="true" className="space-y-7"><div className={`${block} h-12 w-48`} /><div className={`${block} h-[320px] w-full sm:h-[440px]`} /><div className={`${block} h-8 w-2/5`} /><div className="grid grid-cols-2 gap-4 sm:grid-cols-4">{[0, 1, 2, 3].map((item) => <div key={item} className={`${block} aspect-[4/5]`} />)}</div></div>}
  </div>
}
