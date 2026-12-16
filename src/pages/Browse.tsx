import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { LayoutGrid, List, SearchX } from 'lucide-react'
import Seo from '../components/Seo'
import { districtOf } from '../lib/provinces'
import FilterBar from '../components/FilterBar'
import PropertyCard, { PropertyGridSkeleton } from '../components/PropertyCard'
import { Empty } from '../components/ui'
import { filtersToParams, paramsToFilters, searchProperties, type Filters } from '../lib/api'
import { frError } from '../lib/errors'
import type { Property } from '../lib/types'
import { PRICES } from '../lib/config'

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
      .catch((e) => { setError(frError(e, 'Impossible de charger les annonces.')); setItems([]) })
  }, [params])

  const loc = (params.get('location') ?? '').trim()
  const dist = loc ? districtOf(loc) : undefined
  const seoTitle = loc ? `Logement à louer à ${loc}${dist ? ' (district de ' + dist + ')' : ''}, Kinshasa` : 'Annonces de logement à Kinshasa — 24 communes'
  const seoDesc = loc ? `Chambres, appartements, studios et maisons à louer à ${loc}, Kinshasa${dist ? ' (district de ' + dist + ')' : ''}. Photos, prix en dollars et quartiers. Débloquez les coordonnées du propriétaire pour $${PRICES.unlock}.` : 'Recherchez un logement à Kinshasa : filtrer par commune, type de bien, budget, chambres et point de repère.'
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <Seo title={seoTitle} description={seoDesc} path={loc ? `/annonces?location=${encodeURIComponent(loc)}` : '/annonces'} />
      <FilterBar value={filters} onChange={setFilters} onSearch={() => setParams(filtersToParams(filters))} />
      <div className="mb-4 mt-5 flex items-center justify-between">
        <p className="text-sm text-ink-soft"><span className="font-semibold text-ink">{items ? count : '…'}</span> logement{count === 1 ? '' : 's'} trouvé{count === 1 ? '' : 's'}</p>
        <div className="flex gap-1 rounded-lg border border-ink-line p-0.5">
          {([['grid', LayoutGrid, 'Grille'], ['list', List, 'Liste']] as const).map(([k, Icon, label]) => (
            <button key={k} onClick={() => setLayout(k)} className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium ${layout === k ? 'bg-brand-50 text-brand' : 'text-slate-500'}`}><Icon size={14} />{label}</button>
          ))}
        </div>
      </div>
      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
      {items === null ? <PropertyGridSkeleton /> : items.length === 0 ? (
        <Empty icon={<SearchX size={38} />} title="Aucun logement ne correspond à votre recherche" hint="Essayez d'élargir votre budget ou de retirer un filtre." />
      ) : layout === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{items.map((p) => <PropertyCard key={p.id} p={p} />)}</div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">{items.map((p) => <PropertyCard key={p.id} p={p} layout="list" />)}</div>
      )}
    </div>
  )
}
