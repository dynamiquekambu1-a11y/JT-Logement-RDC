import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Banknote, Building2, Check, Download, Eye, KeyRound, Plus, Search, ShieldAlert, Users, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useAsync } from '../../lib/useAsync'
import { PROPERTY_SELECT, sortImages } from '../../lib/api'
import { frError } from '../../lib/errors'
import type { Payment, PrivateInfo, Profile, Property } from '../../lib/types'
import { dateShort, usd } from '../../lib/format'
import { Empty, ErrorBox, Modal, PageSpinner, StatCard, StatusPill } from '../../components/ui'
import { PropertyImage } from '../../components/PropertyCard'
import { PaymentsTable } from '../shared/PaymentsTable'
import { PRICES } from '../../lib/config'

interface Stats { landlords: number; tenants: number; properties: number; available: number; unlocks: number; revenue: number; revenue_publication: number; revenue_unlock: number; pending_review: number; open_reports: number; monthly: { month: string; publication: number; unlock: number }[] }
const monthLabel = (m: string) => new Date(m + '-01').toLocaleDateString('fr-FR', { month: 'short' })

const PROPERTY_STATUS_FR: Record<string, string> = {
  '': 'Tous', pending: 'En attente', active: 'En ligne', draft: 'Brouillons', rejected: 'Refusées', suspended: 'Suspendues', expired: 'Expirées',
}
const PAYMENT_STATUS_FR: Record<string, string> = { pending: 'En attente', paid: 'Payé', failed: 'Échoué', refunded: 'Remboursé' }
const ROLE_FR: Record<string, string> = { landlord: 'Propriétaire', tenant: 'Locataire', admin: 'Administrateur' }
const ACTION_FR: Record<string, string> = {
  property_status: "Statut d'annonce modifié", user_status: "Statut d'utilisateur modifié", refund: 'Paiement remboursé',
  report_resolved: 'Signalement résolu', report_dismissed: 'Signalement rejeté', confirm_payment: 'Paiement confirmé', fail_payment: 'Paiement marqué en échec',
}
const TARGET_FR: Record<string, string> = { property: 'Annonce', user: 'Utilisateur', payment: 'Paiement', report: 'Signalement' }

export function AdminDashboard() {
  const { isOwner } = useAuth()
  const stats = useAsync(async () => { const { data, error } = await supabase.rpc('admin_stats'); if (error) throw error; return data as Stats })
  const pays = useAsync(async () => ((await supabase.from('payments').select('*, properties(title), profiles(full_name,email)').order('created_at', { ascending: false }).limit(6)).data ?? []) as Payment[])
  const latest = useAsync(async () => ((await supabase.from('properties').select(PROPERTY_SELECT).eq('status', 'active').order('published_at', { ascending: false }).limit(2)).data ?? []).map((p) => sortImages(p as Property)))
  const s = stats.data
  if (stats.loading) return <PageSpinner />
  const series = (s?.monthly ?? []).map((m) => ({ name: monthLabel(m.month), Revenus: Number(m.publication) + Number(m.unlock), Publications: Number(m.publication), Déblocages: Number(m.unlock) }))
  return (
    <div className="space-y-5">
      <ErrorBox message={stats.error} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Revenus totaux" value={usd(s?.revenue ?? 0)} icon={<Banknote size={17} />} hint={`Publications ${usd(s?.revenue_publication ?? 0)} · Déblocages ${usd(s?.revenue_unlock ?? 0)}`} />
        <StatCard label="Total des annonces" value={s?.properties ?? 0} icon={<Building2 size={17} />} tone="blue" hint={`${s?.available ?? 0} disponible(s) actuellement`} />
        <StatCard label="Coordonnées débloquées" value={s?.unlocks ?? 0} icon={<KeyRound size={17} />} tone="green" hint={`$${PRICES.unlock} chacune`} />
        <StatCard label="Utilisateurs" value={(s?.landlords ?? 0) + (s?.tenants ?? 0)} icon={<Users size={17} />} tone="pink" hint={`${s?.landlords ?? 0} propriétaires · ${s?.tenants ?? 0} locataires`} />
      </div>
      {(s?.pending_review || s?.open_reports || isOwner) ? (
        <div className="flex flex-wrap gap-3 text-sm">
          {!!s?.pending_review && <Link to="/admin/annonces?status=pending" className="rounded-lg bg-amber-50 px-3 py-2 font-medium text-amber-800">{s.pending_review} annonce(s) en attente de validation →</Link>}
          {!!s?.open_reports && <Link to="/admin/signalements" className="rounded-lg bg-red-50 px-3 py-2 font-medium text-red-700">{s.open_reports} signalement(s) ouvert(s) →</Link>}
          {isOwner && <>
            <Link to="/proprietaire/annonces/nouvelle" className="btn-primary !py-2"><Plus size={16} />Publier une annonce (gratuit, illimité)</Link>
            <Link to="/proprietaire/annonces" className="btn-outline !py-2">Mes annonces</Link>
          </>}
        </div>) : null}
      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="card p-4"><h2 className="font-semibold">Revenus</h2><p className="mb-3 text-xs text-ink-soft">6 derniers mois · USD</p>
          <div className="h-64">{series.length ? <ResponsiveContainer><AreaChart data={series}><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#1d4ed8" stopOpacity={0.2} /><stop offset="100%" stopColor="#1d4ed8" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eaecf0" /><XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} /><YAxis tickLine={false} axisLine={false} fontSize={12} width={48} />
            <Tooltip formatter={(v: number) => usd(v)} /><Area type="stepAfter" dataKey="Revenus" stroke="#1d4ed8" strokeWidth={2} fill="url(#g)" /></AreaChart></ResponsiveContainer> : <p className="flex h-full items-center justify-center text-sm text-ink-soft">Aucune transaction payée pour le moment.</p>}</div></div>
        <div className="card p-4"><h2 className="font-semibold">Revenus par type</h2><p className="mb-3 text-xs text-ink-soft">Suivis séparément</p>
          <div className="h-64">{series.length ? <ResponsiveContainer><BarChart data={series}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eaecf0" /><XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} /><YAxis tickLine={false} axisLine={false} fontSize={12} width={40} /><Tooltip formatter={(v: number) => usd(v)} /><Legend iconType="square" wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="Publications" fill="#1d6bff" radius={[4, 4, 0, 0]} /><Bar dataKey="Déblocages" fill="#d6409f" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer> : <p className="flex h-full items-center justify-center text-sm text-ink-soft">Aucune donnée pour le moment.</p>}</div></div>
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="card p-4"><div className="mb-3 flex justify-between"><h2 className="font-semibold">Transactions récentes</h2><Link to="/admin/paiements" className="text-sm font-medium text-brand">Tout voir</Link></div><PaymentsTable rows={pays.data ?? []} loading={pays.loading} showUser /></div>
        <div className="card p-4"><div className="mb-3 flex justify-between"><h2 className="font-semibold">Dernières annonces</h2><Link to="/admin/annonces" className="text-sm font-medium text-brand">Tout voir</Link></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">{(latest.data ?? []).map((p) => (
            <Link key={p.id} to={`/annonce/${p.id}`} className="overflow-hidden rounded-lg border border-ink-line"><PropertyImage src={p.property_images?.[0]?.url} alt="" className="h-28 w-full" /><div className="p-3"><p className="text-sm font-bold">{usd(p.monthly_rent)}<span className="font-normal text-ink-soft"> /mois</span></p><p className="truncate text-sm">{p.title}</p><p className="mt-1 flex gap-3 text-xs text-ink-soft"><span className="flex items-center gap-1"><Eye size={12} />{p.views}</span><span>♥ {p.likes}</span></p></div></Link>))}
            {!latest.loading && !latest.data?.length && <p className="text-sm text-ink-soft">Aucune annonce active.</p>}</div></div>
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
    if (error) setErr(frError(error)); reload()
  }
  const rows = (data ?? []).filter((u) => (!role || u.role === role) && (`${u.full_name} ${u.email} ${u.phone} ${u.commune ?? ''}`.toLowerCase().includes(q.toLowerCase())))
  return (
    <div className="space-y-4"><ErrorBox message={err} />
      <div className="flex flex-col gap-2 sm:flex-row"><div className="relative flex-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className="input !pl-9" placeholder="Rechercher un nom, e-mail, téléphone ou commune" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input sm:w-48" value={role} onChange={(e) => setRole(e.target.value)}><option value="">Tous les rôles</option><option value="landlord">Propriétaires</option><option value="tenant">Locataires</option><option value="admin">Administrateurs</option></select></div>
      {loading ? <PageSpinner /> : (
        <div className="card overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead><tr className="text-xs text-ink-soft"><th className="p-3 font-medium">Utilisateur</th><th className="p-3 font-medium">Rôle</th><th className="p-3 font-medium">Téléphone</th><th className="p-3 font-medium">Inscription</th><th className="p-3 font-medium">Statut</th><th /></tr></thead>
          <tbody>{rows.map((u) => (
            <tr key={u.id} className="border-t border-ink-line"><td className="p-3"><p className="font-medium">{u.full_name || '—'} {u.verified && <span className="text-xs text-emerald-600">✓ vérifié</span>}</p><p className="text-xs text-ink-soft">{u.email}</p>{u.commune && <p className="text-xs text-ink-soft">{u.preferred_area ? `${u.preferred_area}, ` : ''}{u.commune}</p>}</td>
              <td className="p-3">{ROLE_FR[u.role] ?? u.role}</td><td className="p-3 text-ink-soft">{u.phone ?? '—'}</td><td className="p-3 text-ink-soft">{dateShort(u.created_at)}</td><td className="p-3"><StatusPill status={u.status} /></td>
              <td className="space-x-1 p-3 text-right">{u.role !== 'admin' && (<>
                {u.role === 'landlord' && !u.verified && <button className="btn-outline !px-2.5 !py-1 !text-xs" onClick={() => act(u, 'active', true)}>Vérifier</button>}
                {u.status === 'suspended' ? <button className="btn-outline !px-2.5 !py-1 !text-xs" onClick={() => act(u, 'active')}>Réactiver</button> : <button className="btn-outline !px-2.5 !py-1 !text-xs !text-red-600" onClick={() => confirm(`Suspendre ${u.full_name} ?`) && act(u, 'suspended')}>Suspendre</button>}</>)}</td></tr>))}
          </tbody></table>{!rows.length && <p className="p-8 text-center text-sm text-ink-soft">Aucun utilisateur trouvé.</p>}</div>)}
    </div>
  )
}

export function ManageProperties() {
  const { isOwner } = useAuth()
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
    if (s === 'rejected') { note = prompt('Motif du refus (affiché au propriétaire) :'); if (note === null) return }
    const { error } = await supabase.rpc('admin_set_property_status', { pid: p.id, new_status: s, note })
    if (error) setErr(frError(error)); setView(null); reload()
  }
  const del = async (p: Property) => { if (!confirm(`Supprimer définitivement « ${p.title} » ?`)) return; const { error } = await supabase.from('properties').delete().eq('id', p.id); if (error) setErr(frError(error)); reload() }
  const open = async (p: Property) => { const { data } = await supabase.from('property_private').select('*').eq('property_id', p.id).maybeSingle(); setView({ p, priv: data as PrivateInfo | null }) }
  return (
    <div className="space-y-4"><ErrorBox message={err} />
      <div className="flex flex-wrap gap-2">{['', 'pending', 'active', 'draft', 'rejected', 'suspended', 'expired'].map((s) => (
        <button key={s} onClick={() => setStatus(s)} className={`rounded-full border px-3.5 py-1.5 text-xs font-medium ${status === s ? 'border-brand bg-brand text-white' : 'border-ink-line bg-white text-slate-600'}`}>{PROPERTY_STATUS_FR[s] ?? s}</button>))}</div>
      {loading ? <PageSpinner /> : !data?.length ? <Empty title="Aucune annonce dans cette vue" /> : (
        <div className="card overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr className="text-xs text-ink-soft"><th className="p-3 font-medium">Annonce</th><th className="p-3 font-medium">Propriétaire</th><th className="p-3 font-medium">Loyer</th><th className="p-3 font-medium">Statut</th><th /></tr></thead>
          <tbody>{data.map((p) => (
            <tr key={p.id} className="border-t border-ink-line"><td className="p-3"><div className="flex items-center gap-3"><PropertyImage src={p.property_images?.[0]?.url} alt="" className="h-10 w-14 rounded" /><div><p className="font-medium">{p.title}</p><p className="text-xs text-ink-soft">{p.quartier ? `${p.quartier}, ` : ''}{p.commune}, Kinshasa{p.is_demo ? ' · démo' : ''}</p></div></div></td>
              <td className="p-3 text-ink-soft">{p.owner?.full_name ?? '—'}</td><td className="p-3 font-semibold">{usd(p.monthly_rent)}</td><td className="p-3"><StatusPill status={p.status} /></td>
              <td className="space-x-1 whitespace-nowrap p-3 text-right">{isOwner && <Link to={`/proprietaire/annonces/${p.id}/modifier`} className="btn-outline !px-2.5 !py-1 !text-xs">Modifier</Link>}<button className="btn-outline !px-2.5 !py-1 !text-xs" onClick={() => open(p)}>Examiner</button>
                {p.status === 'pending' && <button className="btn-primary !px-2.5 !py-1 !text-xs" onClick={() => setSt(p, 'active')}>Approuver</button>}
                {p.status === 'active' && <button className="btn-outline !px-2.5 !py-1 !text-xs" onClick={() => setSt(p, 'suspended')}>Suspendre</button>}
                {p.status === 'suspended' && <button className="btn-outline !px-2.5 !py-1 !text-xs" onClick={() => setSt(p, 'active')}>Rétablir</button>}
                <button className="btn-ghost !px-2 !py-1 !text-xs !text-red-600" onClick={() => del(p)}>Supprimer</button></td></tr>))}
          </tbody></table></div>)}
      {view && (
        <Modal title={view.p.title} onClose={() => setView(null)} wide>
          <div className="flex gap-2 overflow-x-auto pb-2">{(view.p.property_images ?? []).map((im, i) => <PropertyImage key={i} src={im.url} alt="" className="h-24 w-36 shrink-0 rounded-lg" />)}</div>
          <p className="mt-2 text-sm text-ink-soft">{view.p.property_type} · {usd(view.p.monthly_rent)}/mois · {view.p.quartier ? `${view.p.quartier}, ` : ''}{view.p.commune}, Kinshasa</p>
          <p className="mt-2 text-sm text-slate-700">{view.p.description}</p>
          <div className="mt-4 rounded-lg bg-ink-bg p-3 text-sm"><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">Coordonnées privées (vérification)</p>
            <p>Adresse : <b>{view.priv?.exact_address ?? '—'}</b></p><p>Téléphone : <b>{view.priv?.phone ?? '—'}</b> · WhatsApp : <b>{view.priv?.whatsapp ?? '—'}</b></p></div>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            {view.p.status !== 'active' && <button className="btn-primary" onClick={() => setSt(view.p, 'active')}>Approuver et publier</button>}
            {view.p.status !== 'rejected' && <button className="btn-outline" onClick={() => setSt(view.p, 'rejected')}>Refuser</button>}
            {view.p.status === 'active' && <button className="btn-outline" onClick={() => setSt(view.p, 'suspended')}>Suspendre</button>}</div>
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
  const confirmPay = async (p: Payment) => {
    const ref = prompt(`Confirmer la réception de ${usd(p.amount)} par Mobile Money ?\n\nRéférence de transaction (facultatif) :`, '')
    if (ref === null) return
    const { error } = await supabase.rpc('admin_confirm_payment', { pay: p.id, ref: ref.trim() || null })
    if (error) setErr(frError(error)); reload()
  }
  const failPay = async (p: Payment) => {
    if (!confirm(`Marquer ce paiement de ${usd(p.amount)} comme ÉCHOUÉ ? L'utilisateur ne sera pas débloqué.`)) return
    const { error } = await supabase.rpc('admin_fail_payment', { pay: p.id })
    if (error) setErr(frError(error)); reload()
  }
  const refund = async (p: Payment) => { if (!confirm(`Enregistrer un remboursement de ${usd(p.amount)} ? ${p.type === 'unlock' ? 'Le locataire perdra accès aux coordonnées. ' : ''}Pensez à renvoyer l'argent par Mobile Money.`)) return; const { error } = await supabase.rpc('admin_refund_payment', { pay: p.id }); if (error) setErr(frError(error)); reload() }
  const exportCsv = () => {
    const rows = [['id', 'date', 'type', 'user', 'email', 'property', 'amount', 'currency', 'status', 'provider_ref'], ...(data ?? []).map((p) => [p.id, p.paid_at ?? p.created_at, p.type, p.profiles?.full_name ?? '', p.profiles?.email ?? '', p.properties?.title ?? '', p.amount, p.currency ?? 'USD', p.status, p.provider_ref ?? ''])]
    const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = `paiements-${new Date().toISOString().slice(0, 10)}.csv`; a.click()
  }
  const paid = (data ?? []).filter((p) => p.status === 'paid')
  const pending = (data ?? []).filter((p) => p.status === 'pending')
  return (
    <div className="space-y-4"><ErrorBox message={err} />
      {pending.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"><b>{pending.length} paiement(s) Mobile Money en attente de vérification.</b> Vérifiez la réception sur votre compte puis cliquez sur « Confirmer ».</p>}
      <div className="grid gap-2 sm:grid-cols-5">
        <select className="input" value={type} onChange={(e) => setType(e.target.value)}><option value="">Tous les types</option><option value="publication">Publication</option><option value="unlock">Déblocage</option></select>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Tous les statuts</option>{['pending', 'paid', 'failed', 'refunded'].map((s) => <option key={s} value={s}>{PAYMENT_STATUS_FR[s]}</option>)}</select>
        <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Du" /><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Au" />
        <button className="btn-outline" onClick={exportCsv}><Download size={15} />Exporter en CSV</button></div>
      <p className="text-sm text-ink-soft">{paid.length} paiement(s) payé(s) · <b className="text-ink">{usd(paid.reduce((a, p) => a + Number(p.amount), 0))}</b> encaissés (avant remboursements)</p>
      <div className="card p-4"><PaymentsTable rows={data ?? []} loading={loading} showUser actions={(p) => (
        <>
          {p.status === 'pending' && <>
            <button className="btn-primary !px-2.5 !py-1 !text-xs" onClick={() => confirmPay(p)}><Check size={13} />Confirmer</button>
            <button className="btn-ghost !px-2 !py-1 !text-xs !text-red-600" onClick={() => failPay(p)}><X size={13} />Échouer</button>
          </>}
          {p.status === 'paid' && <button className="btn-outline !px-2.5 !py-1 !text-xs" onClick={() => refund(p)}>Rembourser</button>}
        </>
      )} /></div>
    </div>
  )
}

export function ManageReports() {
  const [err, setErr] = useState<string | null>(null)
  const { data, loading, reload } = useAsync(async () => ((await supabase.from('reports').select('*, properties(id,title,status), profiles(full_name)').order('created_at', { ascending: false })).data ?? []) as any[])
  const resolve = async (id: string, s: string) => { const { error } = await supabase.rpc('admin_resolve_report', { rid: id, new_status: s }); if (error) setErr(frError(error)); reload() }
  const suspend = async (pid: string, rid: string) => { const { error } = await supabase.rpc('admin_set_property_status', { pid, new_status: 'suspended', note: 'Signalée par un utilisateur' }); if (error) return setErr(frError(error)); resolve(rid, 'resolved') }
  if (loading) return <PageSpinner />
  if (!data?.length) return <Empty icon={<ShieldAlert size={36} />} title="Aucun signalement" hint="Les signalements envoyés par les locataires apparaissent ici." />
  return (
    <div className="space-y-3"><ErrorBox message={err} />{data.map((r) => (
      <div key={r.id} className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div><div className="flex items-center gap-2"><Link to={`/annonce/${r.properties?.id}`} className="font-semibold hover:text-brand">{r.properties?.title ?? 'Annonce supprimée'}</Link><StatusPill status={r.status} /></div>
          <p className="text-sm">{r.reason}</p>{r.details && <p className="text-sm text-ink-soft">{r.details}</p>}<p className="mt-1 text-xs text-ink-soft">Par {r.profiles?.full_name ?? 'inconnu'} · {dateShort(r.created_at)}</p></div>
        {r.status === 'open' && <div className="flex gap-2"><button className="btn-outline !py-1.5 !text-xs" onClick={() => resolve(r.id, 'dismissed')}>Rejeter</button><button className="btn-outline !py-1.5 !text-xs" onClick={() => resolve(r.id, 'resolved')}>Résoudre</button>{r.properties && <button className="btn-danger !py-1.5 !text-xs" onClick={() => suspend(r.properties.id, r.id)}>Suspendre l'annonce</button>}</div>}
      </div>))}
    </div>
  )
}

export function AdminSettings() {
  const [msg, setMsg] = useState<string | null>(null)
  const logs = useAsync(async () => ((await supabase.from('admin_logs').select('*').order('created_at', { ascending: false }).limit(25)).data ?? []) as any[])
  const run = async () => { const { data, error } = await supabase.rpc('admin_run_expiry'); setMsg(error ? frError(error) : `Terminé. ${data} annonce(s) expirée(s).`); logs.reload() }
  return (
    <div className="space-y-5">
      <div className="card p-5"><h2 className="font-semibold">Tarifs (fixes pour le moment)</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">{[['Publication d\'annonce', `$${PRICES.publication}`], ['Durée d\'une annonce', `${PRICES.listingDays} jours`], ['Déblocage des coordonnées', `$${PRICES.unlock}`], ['Publications gratuites', `${PRICES.freeListings} / compte (à vie)`]].map(([k, v]) => <div key={k} className="rounded-lg bg-ink-bg p-3"><p className="text-xs text-ink-soft">{k}</p><p className="text-xl font-bold">{v}</p></div>)}</div>
        <p className="mt-3 text-xs text-ink-soft">Prix en dollars américains (USD), payables par Mobile Money (Airtel Money, Orange Money, M-Pesa) puis confirmés manuellement dans « Paiements ».</p></div>
      <div className="card p-5"><h2 className="font-semibold">Expiration des annonces</h2><p className="mt-1 text-sm text-ink-soft">Expire les annonces au-delà de leurs {PRICES.listingDays} jours et prévient les propriétaires 3 jours avant. Programmez-le chaque jour (voir README) ou lancez-le ici.</p>
        <button className="btn-outline mt-3" onClick={run}>Lancer l'expiration maintenant</button>{msg && <p className="mt-2 text-sm text-ink-soft">{msg}</p>}</div>
      <div className="card p-5"><h2 className="font-semibold">Journal d'activité administrateur</h2>
        <div className="mt-3 divide-y divide-ink-line text-sm">{(logs.data ?? []).map((l) => <div key={l.id} className="flex justify-between gap-3 py-2"><span><b>{ACTION_FR[l.action] ?? 'Action administrateur'}</b> <span className="text-ink-soft">{TARGET_FR[l.target_type] ?? 'Élément'} {String(l.target_id).slice(0, 8)}</span></span><span className="text-xs text-ink-soft">{dateShort(l.created_at)}</span></div>)}{!logs.data?.length && <p className="py-4 text-ink-soft">Aucune activité pour le moment.</p>}</div></div>
    </div>
  )
}
