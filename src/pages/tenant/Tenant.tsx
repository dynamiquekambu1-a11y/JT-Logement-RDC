import { Link } from 'react-router-dom'
import { Heart, KeyRound, Receipt, Search, Unlock } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useAsync } from '../../lib/useAsync'
import { PROPERTY_SELECT, sortImages } from '../../lib/api'
import type { Payment, PrivateInfo, Property } from '../../lib/types'
import { Empty, PageSpinner, StatCard } from '../../components/ui'
import PropertyCard from '../../components/PropertyCard'
import { PaymentsTable } from '../shared/PaymentsTable'
import { dateShort, waLink } from '../../lib/format'
import { PRICES } from '../../lib/config'

export function TenantDashboard() {
  const { profile, favorites } = useAuth()
  const unlocked = useAsync(async () => (await supabase.from('property_unlocks').select('id', { count: 'exact', head: true }).eq('status', 'unlocked')).count ?? 0)
  const pays = useAsync(async () => ((await supabase.from('payments').select('*, properties(title)').order('created_at', { ascending: false }).limit(5)).data ?? []) as Payment[])
  return (
    <div className="space-y-6">
      <div className="card flex flex-col items-start justify-between gap-3 bg-gradient-to-r from-brand to-blue-500 p-6 text-white sm:flex-row sm:items-center">
        <div><h2 className="text-xl font-bold">Bonjour {profile?.full_name.split(' ')[0]}, prêt(e) à trouver votre logement ?</h2><p className="text-sm text-blue-100">Zone recherchée : {profile?.preferred_area || profile?.commune ? [profile?.preferred_area, profile?.commune].filter(Boolean).join(', ') : 'non définie'}</p></div>
        <Link to="/annonces" className="btn bg-white text-brand hover:bg-blue-50"><Search size={16} />Voir les annonces</Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Favoris" value={favorites.size} icon={<Heart size={17} />} tone="pink" />
        <StatCard label="Logements débloqués" value={unlocked.data ?? '–'} icon={<KeyRound size={17} />} tone="green" />
        <StatCard label="Achats" value={pays.data?.filter((p) => p.status === 'paid').length ?? '–'} icon={<Receipt size={17} />} />
      </div>
      <div className="card p-4"><h2 className="mb-3 font-semibold">Achats récents</h2><PaymentsTable rows={pays.data ?? []} loading={pays.loading} /></div>
    </div>
  )
}

export function Favorites() {
  const { favorites } = useAuth()
  const { data, loading } = useAsync(async () => {
    const { data } = await supabase.from('favorites').select(`created_at, properties(${PROPERTY_SELECT})`).order('created_at', { ascending: false })
    return (data ?? []).map((r: any) => r.properties).filter(Boolean).map(sortImages) as Property[]
  }, [favorites.size])
  if (loading) return <PageSpinner />
  if (!data?.length) return <Empty icon={<Heart size={36} />} title="Aucun favori pour le moment" hint="Touchez le cœur sur une annonce pour l'enregistrer ici." action={<Link to="/annonces" className="btn-primary">Voir les annonces</Link>} />
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{data.map((p) => <PropertyCard key={p.id} p={p} />)}</div>
}

export function Unlocked() {
  const { data, loading } = useAsync(async () => {
    const { data } = await supabase.from('property_unlocks').select(`created_at, properties(${PROPERTY_SELECT})`).eq('status', 'unlocked').order('created_at', { ascending: false })
    const rows = (data ?? []).map((r: any) => ({ at: r.created_at, p: sortImages(r.properties) as Property })).filter((r) => r.p?.id)
    const ids = rows.map((r) => r.p.id)
    const { data: priv } = ids.length ? await supabase.from('property_private').select('*').in('property_id', ids) : { data: [] }
    const map = new Map((priv ?? []).map((x: PrivateInfo) => [x.property_id, x]))
    return rows.map((r) => ({ ...r, priv: map.get(r.p.id) }))
  })
  if (loading) return <PageSpinner />
  if (!data?.length) return <Empty icon={<Unlock size={36} />} title="Aucun logement débloqué" hint={`Débloquez les coordonnées d'un propriétaire pour $${PRICES.unlock} : elles resteront ici définitivement.`} action={<Link to="/annonces" className="btn-primary">Voir les annonces</Link>} />
  return (
    <div className="grid gap-4 lg:grid-cols-2">{data.map(({ p, priv, at }) => (
      <div key={p.id} className="card overflow-hidden"><div className="p-2"><PropertyCard p={p} layout="list" /></div>
        <div className="space-y-1 border-t border-ink-line bg-ink-bg px-4 py-3 text-sm">
          <p className="text-xs text-ink-soft">Débloqué le {dateShort(at)}</p>
          <p><span className="text-ink-soft">Adresse :</span> <b>{priv?.exact_address}</b></p>
          <p><span className="text-ink-soft">Téléphone :</span> <a className="font-semibold text-brand" href={`tel:${priv?.phone}`}>{priv?.phone}</a></p>
          {priv && <a className="btn bg-[#25D366] text-white hover:bg-[#1fb857] mt-2 !py-2 w-full" target="_blank" rel="noreferrer" href={waLink(priv.whatsapp, `Bonjour, je suis intéressé(e) par « ${p.title} » sur JT-Logement-RDC.`)}>Discuter sur WhatsApp</a>}
        </div></div>))}
    </div>
  )
}

export function TenantPayments() {
  const { data, loading } = useAsync(async () => ((await supabase.from('payments').select('*, properties(title)').order('created_at', { ascending: false })).data ?? []) as Payment[])
  return <div className="card p-4"><PaymentsTable rows={data ?? []} loading={loading} /></div>
}
