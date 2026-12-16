import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Banknote, Building2, Download, Eye, KeyRound, Search, ShieldAlert, Users } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'
import { PROPERTY_SELECT, sortImages } from '../../lib/api'
import type { Payment, PrivateInfo, Profile, Property } from '../../lib/types'
import { dateShort, zar } from '../../lib/format'
import { Empty, ErrorBox, Modal, PageSpinner, StatCard, StatusPill } from '../../components/ui'
import { PropertyImage } from '../../components/PropertyCard'
import { PaymentsTable } from '../shared/PaymentsTable'
import { PRICES } from '../../lib/config'

interface Stats { landlords: number; students: number; properties: number; available: number; unlocks: number; revenue: number; revenue_publication: number; revenue_unlock: number; pending_review: number; open_reports: number; monthly: { month: string; publication: number; unlock: number }[] }
const monthLabel = (m: string) => new Date(m + '-01').toLocaleDateString('en-GB', { month: 'short' })

export function AdminDashboard() {
  const stats = useAsync(async () => { const { data, error } = await supabase.rpc('admin_stats'); if (error) throw error; return data as Stats })
  const pays = useAsync(async () => ((await supabase.from('payments').select('*, properties(title), profiles(full_name,email)').order('created_at', { ascending: false }).limit(6)).data ?? []) as Payment[])
  const latest = useAsync(async () => ((await supabase.from('properties').select(PROPERTY_SELECT).eq('status', 'active').order('published_at', { ascending: false }).limit(2)).data ?? []).map((p) => sortImages(p as Property)))
  const s = stats.data
  if (stats.loading) return <PageSpinner />
  const series = (s?.monthly ?? []).map((m) => ({ name: monthLabel(m.month), Income: Number(m.publication) + Number(m.unlock), Publications: Number(m.publication), Unlocks: Number(m.unlock) }))
  return (
    <div className="space-y-5">
      <ErrorBox message={stats.error} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total income" value={zar(s?.revenue ?? 0)} icon={<Banknote size={17} />} hint={`Publications ${zar(s?.revenue_publication ?? 0)} · Unlocks ${zar(s?.revenue_unlock ?? 0)}`} />
        <StatCard label="Total properties" value={s?.properties ?? 0} icon={<Building2 size={17} />} tone="blue" hint={`${s?.available ?? 0} available now`} />
        <StatCard label="Contact unlocks" value={s?.unlocks ?? 0} icon={<KeyRound size={17} />} tone="green" hint={`R${PRICES.unlock} each`} />
        <StatCard label="Users" value={(s?.landlords ?? 0) + (s?.students ?? 0)} icon={<Users size={17} />} tone="pink" hint={`${s?.landlords ?? 0} landlords · ${s?.students ?? 0} students`} />
      </div>
      {(s?.pending_review || s?.open_reports) ? (
        <div className="flex flex-wrap gap-3 text-sm">
          {!!s?.pending_review && <Link to="/admin/properties?status=pending" className="rounded-lg bg-amber-50 px-3 py-2 font-medium text-amber-800">{s.pending_review} listing(s) waiting for approval →</Link>}
          {!!s?.open_reports && <Link to="/admin/reports" className="rounded-lg bg-red-50 px-3 py-2 font-medium text-red-700">{s.open_reports} open report(s) →</Link>}
        </div>) : null}
      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="card p-4"><h2 className="font-semibold">Income</h2><p className="mb-3 text-xs text-ink-soft">Last 6 months · ZAR</p>
          <div className="h-64">{series.length ? <ResponsiveContainer><AreaChart data={series}><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#1d4ed8" stopOpacity={0.2} /><stop offset="100%" stopColor="#1d4ed8" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eaecf0" /><XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} /><YAxis tickLine={false} axisLine={false} fontSize={12} width={48} />
            <Tooltip formatter={(v: number) => zar(v)} /><Area type="stepAfter" dataKey="Income" stroke="#1d4ed8" strokeWidth={2} fill="url(#g)" /></AreaChart></ResponsiveContainer> : <p className="flex h-full items-center justify-center text-sm text-ink-soft">No paid transactions yet.</p>}</div></div>
        <div className="card p-4"><h2 className="font-semibold">Revenue by type</h2><p className="mb-3 text-xs text-ink-soft">Tracked separately</p>
          <div className="h-64">{series.length ? <ResponsiveContainer><BarChart data={series}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eaecf0" /><XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} /><YAxis tickLine={false} axisLine={false} fontSize={12} width={40} /><Tooltip formatter={(v: number) => zar(v)} /><Legend iconType="square" wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="Publications" fill="#1d6bff" radius={[4, 4, 0, 0]} /><Bar dataKey="Unlocks" fill="#d6409f" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer> : <p className="flex h-full items-center justify-center text-sm text-ink-soft">No data yet.</p>}</div></div>
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="card p-4"><div className="mb-3 flex justify-between"><h2 className="font-semibold">Recent transactions</h2><Link to="/admin/payments" className="text-sm font-medium text-brand">View all</Link></div><PaymentsTable rows={pays.data ?? []} loading={pays.loading} showUser /></div>
        <div className="card p-4"><div className="mb-3 flex justify-between"><h2 className="font-semibold">Latest listings</h2><Link to="/admin/properties" className="text-sm font-medium text-brand">View all</Link></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">{(latest.data ?? []).map((p) => (
            <Link key={p.id} to={`/property/${p.id}`} className="overflow-hidden rounded-lg border border-ink-line"><PropertyImage src={p.property_images?.[0]?.url} alt="" className="h-28 w-full" /><div className="p-3"><p className="text-sm font-bold">{zar(p.monthly_rent)}<span className="font-normal text-ink-soft"> /month</span></p><p className="truncate text-sm">{p.title}</p><p className="mt-1 flex gap-3 text-xs text-ink-soft"><span className="flex items-center gap-1"><Eye size={12} />{p.views}</span><span>♥ {p.likes}</span></p></div></Link>))}
            {!latest.loading && !latest.data?.length && <p className="text-sm text-ink-soft">No active listings.</p>}</div></div>
      </div>
    </div>
  )
}

export function ManageUsers() {
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const { data, loading, reload } = useAsync(async () => ((await supabase.from('profiles').select('*').order('created_at', { ascending: false })).data ?? []) as Profile[])
  const act = async (u: Profile, status: string, verified?: boolean) => {
    const { error } = await supabase.rpc('admin_set_user_status', { uid: u.id, new_status: status, make_verified: verified ?? null })
    if (error) setErr(error.message); reload()
  }
  const rows = (data ?? []).filter((u) => (!role || u.role === role) && (`${u.full_name} ${u.email} ${u.phone}`.toLowerCase().includes(q.toLowerCase())))
  return (
    <div className="space-y-4"><ErrorBox message={err} />
      <div className="flex flex-col gap-2 sm:flex-row"><div className="relative flex-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className="input !pl-9" placeholder="Search name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input sm:w-44" value={role} onChange={(e) => setRole(e.target.value)}><option value="">All roles</option><option value="landlord">Landlords</option><option value="student">Students</option><option value="admin">Admins</option></select></div>
      {loading ? <PageSpinner /> : (
        <div className="card overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead><tr className="text-xs text-ink-soft"><th className="p-3 font-medium">User</th><th className="p-3 font-medium">Role</th><th className="p-3 font-medium">Phone</th><th className="p-3 font-medium">Joined</th><th className="p-3 font-medium">Status</th><th /></tr></thead>
          <tbody>{rows.map((u) => (
            <tr key={u.id} className="border-t border-ink-line"><td className="p-3"><p className="font-medium">{u.full_name || '—'} {u.verified && <span className="text-xs text-emerald-600">✓ verified</span>}</p><p className="text-xs text-ink-soft">{u.email}</p></td>
              <td className="p-3 capitalize">{u.role}</td><td className="p-3 text-ink-soft">{u.phone ?? '—'}</td><td className="p-3 text-ink-soft">{dateShort(u.created_at)}</td><td className="p-3"><StatusPill status={u.status} /></td>
              <td className="space-x-1 p-3 text-right">{u.role !== 'admin' && (<>
                {u.role === 'landlord' && !u.verified && <button className="btn-outline !px-2.5 !py-1 !text-xs" onClick={() => act(u, 'active', true)}>Verify</button>}
                {u.status === 'suspended' ? <button className="btn-outline !px-2.5 !py-1 !text-xs" onClick={() => act(u, 'active')}>Reactivate</button> : <button className="btn-outline !px-2.5 !py-1 !text-xs !text-red-600" onClick={() => confirm(`Suspend ${u.full_name}?`) && act(u, 'suspended')}>Suspend</button>}</>)}</td></tr>))}
          </tbody></table>{!rows.length && <p className="p-8 text-center text-sm text-ink-soft">No users found.</p>}</div>)}
    </div>
  )
}

export function ManageProperties() {
  const [status, setStatus] = useState(new URLSearchParams(window.location.search).get('status') ?? '')
  const [view, setView] = useState<{ p: Property; priv: PrivateInfo | null } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const { data, loading, reload } = useAsync(async () => {
    let q = supabase.from('properties').select(PROPERTY_SELECT + ', profiles(full_name, phone)').order('created_at', { ascending: false })
    if (status) q = q.eq('status', status)
    return ((await q).data ?? []).map((p: any) => ({ ...sortImages(p as Property), owner: p.profiles })) as (Property & { owner: { full_name: string; phone: string } | null })[]
  }, [status])
  const setSt = async (p: Property, s: string) => {
    let note: string | null = null
    if (s === 'rejected') { note = prompt('Reason for rejection (shown to the landlord):'); if (note === null) return }
    const { error } = await supabase.rpc('admin_set_property_status', { pid: p.id, new_status: s, note })
    if (error) setErr(error.message); setView(null); reload()
  }
  const del = async (p: Property) => { if (!confirm(`Permanently delete "${p.title}"?`)) return; const { error } = await supabase.from('properties').delete().eq('id', p.id); if (error) setErr(error.message); reload() }
  const open = async (p: Property) => { const { data } = await supabase.from('property_private').select('*').eq('property_id', p.id).maybeSingle(); setView({ p, priv: data as PrivateInfo | null }) }
  return (
    <div className="space-y-4"><ErrorBox message={err} />
      <div className="flex flex-wrap gap-2">{['', 'pending', 'active', 'draft', 'rejected', 'suspended', 'expired'].map((s) => (
        <button key={s} onClick={() => setStatus(s)} className={`rounded-full border px-3.5 py-1.5 text-xs font-medium capitalize ${status === s ? 'border-brand bg-brand text-white' : 'border-ink-line bg-white text-slate-600'}`}>{s || 'All'}</button>))}</div>
      {loading ? <PageSpinner /> : !data?.length ? <Empty title="No properties in this view" /> : (
        <div className="card overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr className="text-xs text-ink-soft"><th className="p-3 font-medium">Property</th><th className="p-3 font-medium">Landlord</th><th className="p-3 font-medium">Rent</th><th className="p-3 font-medium">Status</th><th /></tr></thead>
          <tbody>{data.map((p) => (
            <tr key={p.id} className="border-t border-ink-line"><td className="p-3"><div className="flex items-center gap-3"><PropertyImage src={p.property_images?.[0]?.url} alt="" className="h-10 w-14 rounded" /><div><p className="font-medium">{p.title}</p><p className="text-xs text-ink-soft">{p.suburb}, {p.city}{p.is_demo ? ' · demo' : ''}</p></div></div></td>
              <td className="p-3 text-ink-soft">{p.owner?.full_name ?? '—'}</td><td className="p-3 font-semibold">{zar(p.monthly_rent)}</td><td className="p-3"><StatusPill status={p.status} /></td>
              <td className="space-x-1 whitespace-nowrap p-3 text-right"><button className="btn-outline !px-2.5 !py-1 !text-xs" onClick={() => open(p)}>Review</button>
                {p.status === 'pending' && <button className="btn-primary !px-2.5 !py-1 !text-xs" onClick={() => setSt(p, 'active')}>Approve</button>}
                {p.status === 'active' && <button className="btn-outline !px-2.5 !py-1 !text-xs" onClick={() => setSt(p, 'suspended')}>Suspend</button>}
                {p.status === 'suspended' && <button className="btn-outline !px-2.5 !py-1 !text-xs" onClick={() => setSt(p, 'active')}>Reinstate</button>}
                <button className="btn-ghost !px-2 !py-1 !text-xs !text-red-600" onClick={() => del(p)}>Delete</button></td></tr>))}
          </tbody></table></div>)}
      {view && (
        <Modal title={view.p.title} onClose={() => setView(null)} wide>
          <div className="flex gap-2 overflow-x-auto pb-2">{(view.p.property_images ?? []).map((im, i) => <PropertyImage key={i} src={im.url} alt="" className="h-24 w-36 shrink-0 rounded-lg" />)}</div>
          <p className="mt-2 text-sm text-slate-700">{view.p.description}</p>
          <div className="mt-4 rounded-lg bg-ink-bg p-3 text-sm"><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">Private info (for verification)</p>
            <p>Address: <b>{view.priv?.exact_address ?? '—'}</b></p><p>Phone: <b>{view.priv?.phone ?? '—'}</b> · WhatsApp: <b>{view.priv?.whatsapp ?? '—'}</b></p></div>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            {view.p.status !== 'active' && <button className="btn-primary" onClick={() => setSt(view.p, 'active')}>Approve & publish</button>}
            {view.p.status !== 'rejected' && <button className="btn-outline" onClick={() => setSt(view.p, 'rejected')}>Reject</button>}
            {view.p.status === 'active' && <button className="btn-outline" onClick={() => setSt(view.p, 'suspended')}>Suspend</button>}</div>
        </Modal>)}
    </div>
  )
}

export function ManagePayments() {
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const { data, loading, reload } = useAsync(async () => {
    let q = supabase.from('payments').select('*, properties(title), profiles(full_name,email)').order('created_at', { ascending: false }).limit(500)
    if (type) q = q.eq('type', type); if (status) q = q.eq('status', status)
    if (from) q = q.gte('created_at', from); if (to) q = q.lte('created_at', to + 'T23:59:59')
    return ((await q).data ?? []) as Payment[]
  }, [type, status, from, to])
  const refund = async (p: Payment) => { if (!confirm(`Record a refund of ${zar(p.amount)}? ${p.type === 'unlock' ? 'The student will lose access to the contact details. ' : ''}Remember to send the money back through PayFast.`)) return; const { error } = await supabase.rpc('admin_refund_payment', { pay: p.id }); if (error) setErr(error.message); reload() }
  const exportCsv = () => {
    const rows = [['id', 'date', 'type', 'user', 'email', 'property', 'amount', 'status', 'provider_ref'], ...(data ?? []).map((p) => [p.id, p.paid_at ?? p.created_at, p.type, p.profiles?.full_name ?? '', p.profiles?.email ?? '', p.properties?.title ?? '', p.amount, p.status, p.provider_ref ?? ''])]
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `transactions-${new Date().toISOString().slice(0, 10)}.csv`; a.click()
  }
  const paid = (data ?? []).filter((p) => p.status === 'paid')
  return (
    <div className="space-y-4"><ErrorBox message={err} />
      <div className="grid gap-2 sm:grid-cols-5">
        <select className="input" value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option><option value="publication">Publication</option><option value="unlock">Unlock</option></select>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{['pending', 'paid', 'failed', 'refunded'].map((s) => <option key={s}>{s}</option>)}</select>
        <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" /><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        <button className="btn-outline" onClick={exportCsv}><Download size={15} />Export CSV</button></div>
      <p className="text-sm text-ink-soft">{paid.length} paid · <b className="text-ink">{zar(paid.reduce((a, p) => a + Number(p.amount), 0))}</b> gross (before payment fees and refunds)</p>
      <div className="card p-4"><PaymentsTable rows={data ?? []} loading={loading} showUser actions={(p) => p.status === 'paid' && <button className="btn-outline !px-2.5 !py-1 !text-xs" onClick={() => refund(p)}>Refund</button>} /></div>
    </div>
  )
}

export function ManageReports() {
  const [err, setErr] = useState<string | null>(null)
  const { data, loading, reload } = useAsync(async () => ((await supabase.from('reports').select('*, properties(id,title,status), profiles(full_name)').order('created_at', { ascending: false })).data ?? []) as any[])
  const resolve = async (id: string, s: string) => { const { error } = await supabase.rpc('admin_resolve_report', { rid: id, new_status: s }); if (error) setErr(error.message); reload() }
  const suspend = async (pid: string, rid: string) => { const { error } = await supabase.rpc('admin_set_property_status', { pid, new_status: 'suspended', note: 'Reported by a user' }); if (error) return setErr(error.message); resolve(rid, 'resolved') }
  if (loading) return <PageSpinner />
  if (!data?.length) return <Empty icon={<ShieldAlert size={36} />} title="No reports" hint="Reports from students appear here." />
  return (
    <div className="space-y-3"><ErrorBox message={err} />{data.map((r) => (
      <div key={r.id} className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div><div className="flex items-center gap-2"><Link to={`/property/${r.properties?.id}`} className="font-semibold hover:text-brand">{r.properties?.title ?? 'Deleted listing'}</Link><StatusPill status={r.status} /></div>
          <p className="text-sm">{r.reason}</p>{r.details && <p className="text-sm text-ink-soft">{r.details}</p>}<p className="mt-1 text-xs text-ink-soft">By {r.profiles?.full_name ?? 'unknown'} · {dateShort(r.created_at)}</p></div>
        {r.status === 'open' && <div className="flex gap-2"><button className="btn-outline !py-1.5 !text-xs" onClick={() => resolve(r.id, 'dismissed')}>Dismiss</button><button className="btn-outline !py-1.5 !text-xs" onClick={() => resolve(r.id, 'resolved')}>Resolve</button>{r.properties && <button className="btn-danger !py-1.5 !text-xs" onClick={() => suspend(r.properties.id, r.id)}>Suspend listing</button>}</div>}
      </div>))}
    </div>
  )
}

export function AdminSettings() {
  const [msg, setMsg] = useState<string | null>(null)
  const logs = useAsync(async () => ((await supabase.from('admin_logs').select('*').order('created_at', { ascending: false }).limit(25)).data ?? []) as any[])
  const run = async () => { const { data, error } = await supabase.rpc('admin_run_expiry'); setMsg(error ? error.message : `Done. ${data} listing(s) expired.`); logs.reload() }
  return (
    <div className="space-y-5">
      <div className="card p-5"><h2 className="font-semibold">Pricing (fixed in v1)</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">{[['Listing publication', `R${PRICES.publication}`], ['Listing duration', `${PRICES.listingDays} days`], ['Unlock contact details', `R${PRICES.unlock}`]].map(([k, v]) => <div key={k} className="rounded-lg bg-ink-bg p-3"><p className="text-xs text-ink-soft">{k}</p><p className="text-xl font-bold">{v}</p></div>)}</div></div>
      <div className="card p-5"><h2 className="font-semibold">Listing expiry</h2><p className="mt-1 text-sm text-ink-soft">Expires listings past their 30 days and warns landlords 3 days before. Schedule it daily (see README) or run it here.</p>
        <button className="btn-outline mt-3" onClick={run}>Run expiry now</button>{msg && <p className="mt-2 text-sm text-ink-soft">{msg}</p>}</div>
      <div className="card p-5"><h2 className="font-semibold">Admin activity log</h2>
        <div className="mt-3 divide-y divide-ink-line text-sm">{(logs.data ?? []).map((l) => <div key={l.id} className="flex justify-between gap-3 py-2"><span><b>{l.action}</b> <span className="text-ink-soft">{l.target_type} {String(l.target_id).slice(0, 8)}</span></span><span className="text-xs text-ink-soft">{dateShort(l.created_at)}</span></div>)}{!logs.data?.length && <p className="py-4 text-ink-soft">No activity yet.</p>}</div></div>
    </div>
  )
}
