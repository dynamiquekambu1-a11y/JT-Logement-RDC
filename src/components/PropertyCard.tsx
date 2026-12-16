import { Link, useNavigate } from 'react-router-dom'
import { Heart, Home, MapPin } from 'lucide-react'
import { useState } from 'react'
import type { Property } from '../lib/types'
import { usd } from '../lib/format'
import { useAuth } from '../lib/auth'

export function PropertyImage({ src, alt, className = '' }: { src?: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return <div className={`flex items-center justify-center bg-gradient-to-br from-blue-100 to-slate-100 text-blue-300 ${className}`}><Home size={36} /></div>
  }
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className={`object-cover ${className}`} />
}

export default function PropertyCard({ p, layout = 'grid' }: { p: Property; layout?: 'grid' | 'list' }) {
  const { profile, likedIds, toggleLike } = useAuth()
  const [n, setN] = useState(p.likes)
  const nav = useNavigate()
  const liked = likedIds.has(p.id)
  const onHeart = async (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation()
    if (!profile) return nav('/connexion', { state: { from: `/annonce/${p.id}` } })
    const r = await toggleLike(p.id)
    if (r !== null) setN((x) => Math.max(0, x + (r ? 1 : -1)))
  }
  const available = !p.available_from || new Date(p.available_from) <= new Date()
  const list = layout === 'list'
  const place = [p.quartier, p.commune].filter(Boolean).join(', ')
  return (
    <Link to={`/annonce/${p.id}`} className={`group overflow-hidden rounded-xl border border-ink-line bg-white p-2 shadow-card transition hover:shadow-md ${list ? 'flex gap-3 sm:gap-4' : 'block'}`}>
      <div className={`relative overflow-hidden rounded-lg ${list ? 'h-32 w-40 shrink-0 sm:h-36 sm:w-56' : 'aspect-[4/3] w-full'}`}>
        <PropertyImage src={p.property_images?.[0]?.url} alt={p.title} className="h-full w-full transition duration-300 group-hover:scale-105" />
        <span className="absolute bottom-2 left-2 rounded-full bg-white/95 px-2.5 py-0.5 text-xs font-semibold shadow-sm">{usd(p.monthly_rent)}<span className="font-normal text-ink-soft"> /mois</span></span>
        <button onClick={onHeart} aria-label="J'aime" className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-white/95 px-2 py-1 text-xs font-medium shadow-sm">
          <Heart size={14} className={liked ? 'fill-red-500 text-red-500' : 'text-slate-500'} />{n}
        </button>
        {!available && <span className="absolute left-2 top-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">Bientôt</span>}
      </div>
      <div className={`min-w-0 ${list ? 'flex-1 py-1 pr-2' : 'px-1 pb-1 pt-3'}`}>
        <h3 className="truncate text-[15px] font-semibold">{p.title}</h3>
        <p className="mt-0.5 flex items-center gap-1 truncate text-[13px] text-ink-soft"><MapPin size={12} />{place || p.commune}, Kinshasa</p>
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-ink-line pt-2.5">
          {[['Type', p.property_type], ['Chambres', `${p.bedrooms} ch.`], ['Salles de bain', `${p.bathrooms} sdb`]].map(([k, v]) => (
            <div key={k} className="min-w-0"><p className="text-[10px] font-semibold text-slate-700">{k}</p><p className="truncate text-[11px] text-ink-soft">{v}</p></div>
          ))}
        </div>
      </div>
    </Link>
  )
}

export const PropertyGridSkeleton = ({ n = 8 }: { n?: number }) => (
  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
    {Array.from({ length: n }).map((_, i) => (
      <div key={i} className="animate-pulse rounded-xl border border-ink-line p-2"><div className="aspect-[4/3] rounded-lg bg-slate-100" /><div className="mt-3 h-4 w-2/3 rounded bg-slate-100" /><div className="mt-2 h-3 w-1/2 rounded bg-slate-100" /></div>
    ))}
  </div>
)
