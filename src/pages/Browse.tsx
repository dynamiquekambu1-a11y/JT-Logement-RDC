import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { LayoutGrid, List, SearchX } from 'lucide-react'
import Seo from '../components/Seo'
import { provinceOf } from '../lib/provinces'
import FilterBar from '../components/FilterBar'
import PropertyCard, { PropertyGridSkeleton } from '../components/PropertyCard'
import { Empty } from '../components/ui'
import { filtersToParams, paramsToFilters, searchProperties, type Filters } from '../lib/api'
import type { Property } from '../lib/types'

export default function Browse() {
  const [params, setParams] = useSearchParams()
  const [filters, setFilters] = useState<Filters>(paramsToFilters(params))
  const [items, setItems] = useState<Property[] | null>(null)
  const [count, setCount] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [layout, setLayout] = useState<'grid' | 'list'>('grid')

  useEffect(() => {
    setItems(null)
    searchProperties(paramsToFilters(params))
      .then((r) => { setItems(r.items); setCount(r.count); setError(null) })
      .catch((e) => { setError(e.message); setItems([]) })
  }, [params])

  const loc = (params.get('location') ?? '').trim()
  const prov = provinceOf(loc)
  const seoTitle = loc ? `Student accommodation in ${loc}${prov ? ', ' + prov : ''}` : 'Browse student accommodation in South Africa'
  const seoDesc = loc ? `Rooms, flats and houses for students in ${loc}${prov ? ' (' + prov + ')' : ''}. Prices in Rand, photos and suburbs. Unlock landlord contact details for R50.` : 'Search student rooms, apartments and houses near South African universities. Filter by city, suburb, price, bedrooms and university.'
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <Seo title={seoTitle} description={seoDesc} path={loc ? `/browse?location=${encodeURIComponent(loc)}` : '/browse'} />
      <FilterBar value={filters} onChange={setFilters} onSearch={() => setParams(filtersToParams(filters))} />
      <div className="mb-4 mt-5 flex items-center justify-between">
        <p className="text-sm text-ink-soft">Result <span className="font-semibold text-ink">{items ? count : '…'}</span> {count === 1 ? 'property' : 'properties'}</p>
        <div className="flex gap-1 rounded-lg border border-ink-line p-0.5">
          {([['grid', LayoutGrid, 'Grid'], ['list', List, 'List']] as const).map(([k, Icon, label]) => (
            <button key={k} onClick={() => setLayout(k)} className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium ${layout === k ? 'bg-brand-50 text-brand' : 'text-slate-500'}`}><Icon size={14} />{label}</button>
          ))}
        </div>
      </div>
      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
      {items === null ? <PropertyGridSkeleton /> : items.length === 0 ? (
        <Empty icon={<SearchX size={38} />} title="No properties match your search" hint="Try widening your price range or removing a filter." />
      ) : layout === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{items.map((p) => <PropertyCard key={p.id} p={p} />)}</div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">{items.map((p) => <PropertyCard key={p.id} p={p} layout="list" />)}</div>
      )}
    </div>
  )
}
