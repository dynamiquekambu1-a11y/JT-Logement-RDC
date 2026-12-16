import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Eye, FileClock, Heart, KeyRound, ListChecks, Plus, TimerOff, Home, CheckCircle2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useAsync } from '../../lib/useAsync'
import { PROPERTY_SELECT, sortImages } from '../../lib/api'
import { frError } from '../../lib/errors'
import type { Payment, Property } from '../../lib/types'
import { dateShort, daysLeft, usd } from '../../lib/format'
import { Empty, ErrorBox, PageSpinner, StatCard, StatusPill } from '../../components/ui'
import { PropertyImage } from '../../components/PropertyCard'
import { PaymentsTable } from '../shared/PaymentsTable'
import { PRICES } from '../../lib/config'

export function LandlordDashboard() {
  const { profile, isOwner } = useAuth()
  const quota = useAsync(async () => (await supabase.rpc('landlord_quota')).data as { limit: number | null; used: number; remaining?: number | null; unlimited?: boolean })
  const stats = useAsync(async () => (await supabase.rpc('landlord_stats')).data as Record<string, number>)
  const props = useAsync(async () => {
    if (!profile) return []
    const { data } = await supabase.from('properties').select(PROPERTY_SELECT).eq('landlord_id', profile.id).order('created_at', { ascending: false }).limit(4)
    return ((data ?? []) as Property[]).map(sortImages)
  }, [profile?.id])
  const pays = useAsync(async () => {
    if (!profile) return []
    const { data } = await supabase.from('payments').select('*, properties(title)').eq('user_id', profile.id).order('created_at', { ascending: false }).limit(5)
    return (data ?? []) as Payment[]
  }, [profile?.id])
  const s = stats.data
  const unlimited = isOwner || quota.data?.unlimited === true
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total des annonces" value={s?.total ?? '–'} icon={<ListChecks size={17} />} />
        <StatCard label="En ligne" value={s?.active ?? '–'} icon={<CheckCircle2 size={17} />} tone="green" />
        <StatCard label="En attente de validation" value={s?.pending ?? '–'} icon={<FileClock size={17} />} tone="amber" />
        <StatCard label="Expirées" value={s?.expired ?? '–'} icon={<TimerOff size={17} />} tone="pink" />
        <StatCard label="J'aime" value={s?.likes ?? '–'} icon={<Heart size={17} />} tone="pink" />
        <StatCard label="Vues" value={s?.views ?? '–'} icon={<Eye size={17} />} />
        <StatCard label="Publications gratuites restantes" value={unlimited ? 'Illimité' : quota.data && quota.data.limit != null ? Math.max(0, Number(quota.data.remaining ?? quota.data.limit - quota.data.used)) + ' / ' + quota.data.limit : '–'} icon={<ListChecks size={17} />} tone="green" hint={unlimited ? 'Publications gratuites illimitées (compte propriétaire principal).' : `${PRICES.freeListings} au total par compte (à vie, jamais réinitialisées), puis $${PRICES.publication}`} />
        <StatCard label="Coordonnées débloquées" value={s?.unlocks ?? '–'} icon={<KeyRound size={17} />} tone="green" hint={`Locataires ayant payé $${PRICES.unlock}`} />
        <Link to="/proprietaire/annonces/nouvelle" className="card flex flex-col items-center justify-center gap-2 border-dashed p-4 text-brand hover:bg-brand-50"><Plus /><span className="text-sm font-semibold">Nouvelle annonce</span></Link>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="card p-4"><div className="mb-3 flex justify-between"><h2 className="font-semibold">Annonces récentes</h2><Link to="/proprietaire/annonces" className="text-sm font-medium text-brand">Tout voir</Link></div>
          {props.loading ? <PageSpinner /> : props.data?.length ? props.data.map((p) => (
            <Link key={p.id} to={`/proprietaire/annonces/${p.id}/modifier`} className="flex items-center gap-3 border-t border-ink-line py-2.5 first:border-0"><PropertyImage src={p.property_images?.[0]?.url} alt="" className="h-12 w-16 rounded-lg" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{p.title}</p><p className="text-xs text-ink-soft">{usd(p.monthly_rent)} · {p.commune}</p></div><StatusPill status={p.status} /></Link>
          )) : <Empty icon={<Home size={32} />} title="Aucune annonce pour le moment" hint="Créez votre première annonce pour toucher des locataires à Kinshasa." />}
        </div>
        <div className="card p-4"><div className="mb-3 flex justify-between"><h2 className="font-semibold">Paiements récents</h2><Link to="/proprietaire/paiements" className="text-sm font-medium text-brand">Tout voir</Link></div><PaymentsTable rows={pays.data ?? []} loading={pays.loading} /></div>
      </div>
    </div>
  )
}

export function MyListings() {
  const nav = useNavigate()
  const { profile, isOwner } = useAuth()
  const { data, loading, reload, error } = useAsync(async () => {
    if (!profile) return []
    const { data, error } = await supabase.from('properties').select(PROPERTY_SELECT).eq('landlord_id', profile.id).order('created_at', { ascending: false })
    if (error) throw error
    return ((data ?? []) as Property[]).map(sortImages)
  }, [profile?.id])
  const [err, setErr] = useState<string | null>(null)
  const publishFree = async (p: Property) => {
    setErr(null)
    const { error } = await supabase.rpc('submit_free_listing', { pid: p.id })
    if (error) setErr(frError(error))
    reload()
  }
  const deactivate = async (p: Property) => { const { error } = await supabase.from('properties').update({ status: 'expired' }).eq('id', p.id); if (error) setErr(frError(error)); reload() }
  const remove = async (p: Property) => {
    if (!confirm(`Supprimer « ${p.title} » ? Cette action est irréversible.`)) return
    const { error } = await supabase.from('properties').delete().eq('id', p.id)
    if (error) setErr(frError(error)); reload()
  }
  return (
    <div>
      <div className="mb-4 flex items-center justify-between"><p className="text-sm text-ink-soft">Gérez, renouvelez ou désactivez vos annonces.</p><Link to="/proprietaire/annonces/nouvelle" className="btn-primary !py-2"><Plus size={16} />Nouvelle annonce</Link></div>
      <ErrorBox message={err ?? error} />
      {loading ? <PageSpinner /> : !data?.length ? <Empty icon={<Home size={36} />} title="Aucune annonce pour le moment" hint={isOwner ? `Vos annonces sont publiées gratuitement et immédiatement en ligne pour ${PRICES.listingDays} jours.` : `La publication coûte $${PRICES.publication} pour ${PRICES.listingDays} jours (${PRICES.freeListings} annonces gratuites au total par compte).`} action={<Link to="/proprietaire/annonces/nouvelle" className="btn-primary">Créer une annonce</Link>} /> : (
        <div className="space-y-3">{data.map((p) => (
          <div key={p.id} className="card flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
            <PropertyImage src={p.property_images?.[0]?.url} alt="" className="h-28 w-full rounded-lg sm:h-20 sm:w-32" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><p className="truncate font-semibold">{p.title}</p><StatusPill status={p.status} /></div>
              <p className="text-sm text-ink-soft">{usd(p.monthly_rent)} · {p.quartier ? `${p.quartier}, ` : ''}{p.commune}, Kinshasa</p>
              <p className="mt-0.5 text-xs text-ink-soft">{p.status === 'active' ? `Expire le ${dateShort(p.expires_at)} (${daysLeft(p.expires_at)} jours restants) · ` : ''}{p.views} vues · {p.likes} J'aime</p>
              {p.status === 'rejected' && p.reject_reason && <p className="mt-1 text-xs text-red-600">Motif : {p.reject_reason}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {['draft', 'rejected'].includes(p.status) && (isOwner
                ? <button className="btn-primary !py-1.5 !text-xs" onClick={() => publishFree(p)}>Publier gratuitement</button>
                : <button className="btn-primary !py-1.5 !text-xs" onClick={() => nav(`/paiement/publication/${p.id}`)}>Vérifier & publier</button>)}
              {p.status === 'expired' && (isOwner
                ? <button className="btn-primary !py-1.5 !text-xs" onClick={() => publishFree(p)}>Renouveler gratuitement</button>
                : <button className="btn-primary !py-1.5 !text-xs" onClick={() => nav(`/paiement/publication/${p.id}`)}>Renouveler</button>)}
              {p.status === 'active' && <Link to={`/annonce/${p.id}`} className="btn-outline !py-1.5 !text-xs">Voir</Link>}
              {['draft', 'rejected', 'active', 'pending'].includes(p.status) && <Link to={`/proprietaire/annonces/${p.id}/modifier`} className="btn-outline !py-1.5 !text-xs">Modifier</Link>}
              {p.status === 'active' && <button className="btn-outline !py-1.5 !text-xs" onClick={() => deactivate(p)}>Désactiver</button>}
              {['draft', 'rejected', 'expired'].includes(p.status) && <button className="btn-ghost !py-1.5 !text-xs !text-red-600" onClick={() => remove(p)}>Supprimer</button>}
            </div>
          </div>))}
        </div>
      )}
    </div>
  )
}

export function LandlordPayments() {
  const { data, loading } = useAsync(async () => {
    const { data } = await supabase.from('payments').select('*, properties(title)').order('created_at', { ascending: false })
    return (data ?? []) as Payment[]
  })
  return <div className="card p-4"><PaymentsTable rows={data ?? []} loading={loading} /></div>
}
