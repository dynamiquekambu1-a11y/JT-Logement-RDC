import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Eye, FileClock, Heart, KeyRound, ListChecks, Plus, TimerOff, Home, CheckCircle2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'
import { PROPERTY_SELECT, sortImages } from '../../lib/api'
import type { Payment, Property } from '../../lib/types'
import { dateShort, daysLeft, zar } from '../../lib/format'
import { Empty, ErrorBox, PageSpinner, StatCard, StatusPill } from '../../components/ui'
import { PropertyImage } from '../../components/PropertyCard'
import { PaymentsTable } from '../shared/PaymentsTable'

export function LandlordDashboard() {
  const quota = useAsync(async () => (await supabase.rpc('landlord_quota')).data as { limit: number; used: number })
  const stats = useAsync(async () => (await supabase.rpc('landlord_stats')).data as Record<string, number>)
  const props = useAsync(async () => {
    const { data } = await supabase.from('properties').select(PROPERTY_SELECT).order('created_at', { ascending: false }).limit(4)
    return ((data ?? []) as Property[]).map(sortImages)
  })
  const pays = useAsync(async () => {
    const { data } = await supabase.from('payments').select('*, properties(title)').order('created_at', { ascending: false }).limit(5)
    return (data ?? []) as Payment[]
  })
  const s = stats.data
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total listings" value={s?.total ?? '–'} icon={<ListChecks size={17} />} />
        <StatCard label="Active" value={s?.active ?? '–'} icon={<CheckCircle2 size={17} />} tone="green" />
        <StatCard label="Awaiting approval" value={s?.pending ?? '–'} icon={<FileClock size={17} />} tone="amber" />
        <StatCard label="Expired" value={s?.expired ?? '–'} icon={<TimerOff size={17} />} tone="pink" />
        <StatCard label="Likes" value={s?.likes ?? '–'} icon={<Heart size={17} />} tone="pink" />
        <StatCard label="Views" value={s?.views ?? '–'} icon={<Eye size={17} />} />
        <StatCard label="Free posts left" value={quota.data ? Math.max(0, quota.data.limit - quota.data.used) + ' / ' + quota.data.limit : '–'} icon={<ListChecks size={17} />} tone="green" hint="Resets monthly, then R150" />
        <StatCard label="Contact unlocks" value={s?.unlocks ?? '–'} icon={<KeyRound size={17} />} tone="green" hint="Students who paid R50" />
        <Link to="/landlord/listings/new" className="card flex flex-col items-center justify-center gap-2 border-dashed p-4 text-brand hover:bg-brand-50"><Plus /><span className="text-sm font-semibold">New listing</span></Link>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="card p-4"><div className="mb-3 flex justify-between"><h2 className="font-semibold">Recent listings</h2><Link to="/landlord/listings" className="text-sm font-medium text-brand">View all</Link></div>
          {props.loading ? <PageSpinner /> : props.data?.length ? props.data.map((p) => (
            <Link key={p.id} to={`/landlord/listings/${p.id}/edit`} className="flex items-center gap-3 border-t border-ink-line py-2.5 first:border-0"><PropertyImage src={p.property_images?.[0]?.url} alt="" className="h-12 w-16 rounded-lg" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{p.title}</p><p className="text-xs text-ink-soft">{zar(p.monthly_rent)} · {p.suburb}</p></div><StatusPill status={p.status} /></Link>
          )) : <Empty icon={<Home size={32} />} title="No listings yet" hint="Create your first listing to reach students." />}
        </div>
        <div className="card p-4"><div className="mb-3 flex justify-between"><h2 className="font-semibold">Recent payments</h2><Link to="/landlord/payments" className="text-sm font-medium text-brand">View all</Link></div><PaymentsTable rows={pays.data ?? []} loading={pays.loading} /></div>
      </div>
    </div>
  )
}

export function MyListings() {
  const nav = useNavigate()
  const { data, loading, reload, error } = useAsync(async () => {
    const { data, error } = await supabase.from('properties').select(PROPERTY_SELECT).order('created_at', { ascending: false })
    if (error) throw error
    return ((data ?? []) as Property[]).map(sortImages)
  })
  const [err, setErr] = useState<string | null>(null)
  const deactivate = async (p: Property) => { const { error } = await supabase.from('properties').update({ status: 'expired' }).eq('id', p.id); if (error) setErr(error.message); reload() }
  const remove = async (p: Property) => {
    if (!confirm(`Delete "${p.title}"? This cannot be undone.`)) return
    const { error } = await supabase.from('properties').delete().eq('id', p.id)
    if (error) setErr(error.message); reload()
  }
  return (
    <div>
      <div className="mb-4 flex items-center justify-between"><p className="text-sm text-ink-soft">Manage, renew or deactivate your listings.</p><Link to="/landlord/listings/new" className="btn-primary !py-2"><Plus size={16} />New listing</Link></div>
      <ErrorBox message={err ?? error} />
      {loading ? <PageSpinner /> : !data?.length ? <Empty icon={<Home size={36} />} title="No listings yet" hint={`Publishing costs R150 for 30 days.`} action={<Link to="/landlord/listings/new" className="btn-primary">Create a listing</Link>} /> : (
        <div className="space-y-3">{data.map((p) => (
          <div key={p.id} className="card flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
            <PropertyImage src={p.property_images?.[0]?.url} alt="" className="h-28 w-full rounded-lg sm:h-20 sm:w-32" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><p className="truncate font-semibold">{p.title}</p><StatusPill status={p.status} /></div>
              <p className="text-sm text-ink-soft">{zar(p.monthly_rent)} · {p.suburb}, {p.city}</p>
              <p className="mt-0.5 text-xs text-ink-soft">{p.status === 'active' ? `Expires ${dateShort(p.expires_at)} (${daysLeft(p.expires_at)} days left) · ` : ''}{p.views} views · {p.likes} likes</p>
              {p.status === 'rejected' && p.reject_reason && <p className="mt-1 text-xs text-red-600">Reason: {p.reject_reason}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {['draft', 'rejected'].includes(p.status) && <button className="btn-primary !py-1.5 !text-xs" onClick={() => nav(`/checkout/publication/${p.id}`)}>Preview & publish</button>}
              {p.status === 'expired' && <button className="btn-primary !py-1.5 !text-xs" onClick={() => nav(`/checkout/publication/${p.id}`)}>Renew</button>}
              {p.status === 'active' && <Link to={`/property/${p.id}`} className="btn-outline !py-1.5 !text-xs">View</Link>}
              {['draft', 'rejected', 'active', 'pending'].includes(p.status) && <Link to={`/landlord/listings/${p.id}/edit`} className="btn-outline !py-1.5 !text-xs">Edit</Link>}
              {p.status === 'active' && <button className="btn-outline !py-1.5 !text-xs" onClick={() => deactivate(p)}>Deactivate</button>}
              {['draft', 'rejected', 'expired'].includes(p.status) && <button className="btn-ghost !py-1.5 !text-xs !text-red-600" onClick={() => remove(p)}>Delete</button>}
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
