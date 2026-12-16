import { BedDouble, Building2, MapPin, Tag } from 'lucide-react'
import { Dropdown } from './ui'
import { COMMUNES, LANDMARKS, PROPERTY_TYPES } from '../lib/config'
import type { Filters } from '../lib/api'

export default function FilterBar({ value, onChange, onSearch }: { value: Filters; onChange: (f: Filters) => void; onSearch: () => void }) {
  const set = (patch: Partial<Filters>) => onChange({ ...value, ...patch })
  const priceLabel = value.minPrice || value.maxPrice ? `$${value.minPrice || '0'} – ${value.maxPrice ? '$' + value.maxPrice : 'peu importe'}` : 'Budget ($/mois)'
  const bedLabel = value.beds || value.furnished || value.availableNow ? `${value.beds ? value.beds + '+ chambres' : 'Chambres'}${value.furnished ? ' · ' + (value.furnished === 'yes' ? 'Meublé' : 'Non meublé') : ''}` : 'Chambres & confort'
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSearch() }} className="grid grid-cols-2 gap-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr_auto]">
      <div className="relative col-span-2 lg:col-span-1">
        <MapPin size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input className="input !h-11 !pl-9" placeholder="Commune ou quartier (ex. Gombe)" value={value.location ?? ''} onChange={(e) => set({ location: e.target.value })} />
      </div>
      <Dropdown label={value.type || 'Type de bien'} active={!!value.type} icon={<Building2 size={15} className="text-slate-400" />}>
        <div className="space-y-1">
          {['', ...PROPERTY_TYPES].map((t) => (
            <button type="button" key={t || 'any'} onClick={() => set({ type: t })} className={`block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-ink-bg ${value.type === t ? 'bg-brand-50 font-medium text-brand' : ''}`}>{t || 'Tous les types'}</button>
          ))}
        </div>
      </Dropdown>
      <Dropdown label={priceLabel} active={!!(value.minPrice || value.maxPrice)} align="right" icon={<Tag size={15} className="text-slate-400" />}>
        <div className="grid grid-cols-2 gap-2">
          <div><label className="label !text-xs">Min ($)</label><input type="number" min={0} className="input" value={value.minPrice ?? ''} onChange={(e) => set({ minPrice: e.target.value })} /></div>
          <div><label className="label !text-xs">Max ($)</label><input type="number" min={0} className="input" value={value.maxPrice ?? ''} onChange={(e) => set({ maxPrice: e.target.value })} /></div>
        </div>
      </Dropdown>
      <Dropdown label={bedLabel} active={!!(value.beds || value.furnished || value.availableNow)} icon={<BedDouble size={15} className="text-slate-400" />}>
        <div className="space-y-3">
          <div><p className="label !text-xs">Chambres</p><div className="flex gap-1.5">{['', '1', '2', '3', '4'].map((b) => (
            <button type="button" key={b || 'any'} onClick={() => set({ beds: b })} className={`flex-1 rounded-lg border py-2 text-sm ${value.beds === b ? 'border-brand bg-brand-50 text-brand' : 'border-ink-line'}`}>{b ? b + '+' : 'Tous'}</button>))}</div></div>
          <div><p className="label !text-xs">Ameublement</p><div className="flex gap-1.5">{([['', 'Tous'], ['yes', 'Meublé'], ['no', 'Non meublé']] as const).map(([k, l]) => (
            <button type="button" key={k} onClick={() => set({ furnished: k })} className={`flex-1 rounded-lg border py-2 text-xs ${(value.furnished ?? '') === k ? 'border-brand bg-brand-50 text-brand' : 'border-ink-line'}`}>{l}</button>))}</div></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!value.availableNow} onChange={(e) => set({ availableNow: e.target.checked })} /> Disponible maintenant</label>
        </div>
      </Dropdown>
      <div>
        <select className="input !h-11" value={value.landmark ?? ''} onChange={(e) => set({ landmark: e.target.value })} aria-label="Point de repère">
          <option value="">Point de repère</option>
          {LANDMARKS.map((u) => <option key={u}>{u}</option>)}
        </select>
      </div>
      <button type="submit" className="btn-primary col-span-2 !h-11 !px-8 lg:col-span-1">Rechercher</button>
    </form>
  )
}

export const COMMUNE_OPTIONS = COMMUNES
