import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BadgeCheck, Camera, Home as HomeIcon, Image as ImageIcon, KeyRound, Loader2, MapPin, PlusCircle, Search, Share2, ShieldCheck } from 'lucide-react'
import FilterBar from '../components/FilterBar'
import Seo from '../components/Seo'
import PostCard from '../components/PostCard'
import { Empty } from '../components/ui'
import { useToast } from '../components/Toast'
import { useAuth } from '../lib/auth'
import { searchProperties, type Filters } from '../lib/api'
import { frError } from '../lib/errors'
import type { Property } from '../lib/types'
import { PRICES } from '../lib/config'

const PAGE = 6

function PostSkeleton() {
  return <div className="card animate-pulse p-4"><div className="flex gap-3"><div className="h-10 w-10 rounded-full bg-ink-bg" /><div className="flex-1 space-y-2"><div className="h-3 w-1/3 rounded bg-ink-bg" /><div className="h-3 w-1/4 rounded bg-ink-bg" /></div></div><div className="mt-4 h-4 w-2/3 rounded bg-ink-bg" /><div className="mt-3 aspect-[4/3] rounded-lg bg-ink-bg" /></div>
}

export default function Home() {
  const toast = useToast()
  const { profile } = useAuth()
  const [filters, setFilters] = useState<Filters>({})
  const [applied, setApplied] = useState<Filters>({})
  const [items, setItems] = useState<Property[] | null>(null)
  const [total, setTotal] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'posts' | 'photos' | 'about'>('posts')

  const load = useCallback(async (f: Filters, offset: number) => {
    setBusy(true)
    try {
      const r = await searchProperties(f, { limit: PAGE, offset })
      setItems((prev) => (offset ? [...(prev ?? []), ...r.items] : r.items))
      setTotal(r.count); setError(null)
    } catch (e: any) { setError(frError(e, 'Impossible de charger les annonces.')); setItems((p) => p ?? []) }
    finally { setBusy(false) }
  }, [])
  useEffect(() => { load(applied, 0) }, [applied, load])

  const post = profile?.role === 'landlord' ? '/proprietaire/annonces/nouvelle' : profile ? '/proprietaires' : '/inscription?role=landlord'
  const share = async () => {
    const url = window.location.origin
    try { if (navigator.share) await navigator.share({ title: 'JT-Logement-RDC', url }); else { await navigator.clipboard.writeText(url); toast('Lien copié') } } catch { /* annulé */ }
  }
  const photos = (items ?? []).flatMap((p) => (p.property_images ?? []).map((i) => ({ ...i, pid: p.id, title: p.title })))

  return (
    <div className="bg-ink-bg">
      <Seo title="Logement à Kinshasa — chambres, appartements et maisons à louer" path="/" description={`Trouvez un logement à Kinshasa : chambres, appartements, studios et maisons dans les 24 communes (Gombe, Ngaliema, Limete, Lemba…). Consultez gratuitement et débloquez les coordonnées du propriétaire pour $${PRICES.unlock}.`} />
      <div className="bg-white shadow-sm">
        <div className="mx-auto max-w-5xl">
          <div className="relative h-44 overflow-hidden bg-brand-50 sm:h-72 sm:rounded-b-2xl">
            <img src="/images/banners/banniere-accueil-kinshasa.jpg" alt="Maison à louer à Kinshasa, RDC" width={1200} height={525} className="h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
          </div>
          <div className="relative px-4 pb-0 sm:px-8">
            <div className="-mt-12 flex flex-col gap-4 sm:-mt-10 sm:flex-row sm:items-end">
              <img src="/images/logo/logo-marque.png" alt="JT Logement RDC" width={144} height={144} className="h-24 w-24 rounded-full border-4 border-white bg-white object-contain shadow-md sm:h-36 sm:w-36" />
              <div className="flex-1 pb-1">
                <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">JT-Logement-RDC <BadgeCheck size={22} className="text-brand" /></h1>
                <p className="text-sm text-ink-soft">Logement à Kinshasa, RDC · 24 communes · {total} annonce{total === 1 ? '' : 's'}</p>
              </div>
              <div className="flex flex-wrap gap-2 pb-1">
                <Link to="/annonces" className="btn-primary"><Search size={16} />Rechercher</Link>
                <Link to={post} className="btn bg-ink-bg text-ink hover:bg-ink-line"><PlusCircle size={16} />Publier</Link>
                <button onClick={share} className="btn bg-ink-bg text-ink hover:bg-ink-line" aria-label="Partager la page"><Share2 size={16} /></button>
              </div>
            </div>
            <div className="mt-4 flex gap-1 border-t border-ink-line pt-1">
              {([['posts', 'Annonces'], ['photos', 'Photos'], ['about', 'À propos']] as const).map(([k, l]) => (
                <button key={k} onClick={() => setTab(k)} className={`border-b-[3px] px-4 py-3 text-sm font-semibold transition ${tab === k ? 'border-brand text-brand' : 'border-transparent text-ink-soft hover:bg-ink-bg'}`}>{l}</button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-5xl gap-4 px-0 py-4 sm:px-4 lg:grid-cols-[320px_1fr]">
        <aside className="order-2 space-y-4 px-4 sm:px-0 lg:order-1 lg:sticky lg:top-20 lg:self-start">
          <div className="card space-y-3 p-4 text-sm">
            <h2 className="text-lg font-bold">Présentation</h2>
            <p className="flex gap-2"><HomeIcon size={18} className="shrink-0 text-ink-soft" />Chambres, appartements, studios et maisons à louer à Kinshasa.</p>
            <p className="flex gap-2"><MapPin size={18} className="shrink-0 text-ink-soft" />Gombe · Ngaliema · Limete · Lemba · Masina · Bandalungwa…</p>
            <p className="flex gap-2"><KeyRound size={18} className="shrink-0 text-ink-soft" />Débloquez l'adresse et le téléphone pour ${PRICES.unlock}, une seule fois par annonce.</p>
            <p className="flex gap-2"><ShieldCheck size={18} className="shrink-0 text-ink-soft" />Chaque annonce est vérifiée par un administrateur.</p>
          </div>
          <div className="card space-y-2 p-4 text-sm">
            <h2 className="text-lg font-bold">Propriétaires</h2>
            <p className="text-ink-soft">{PRICES.freeListings} annonces gratuites au total par compte (à vie). Au-delà, ${PRICES.publication} par annonce pour {PRICES.listingDays} jours.</p>
            <Link to={post} className="btn-primary w-full">Publier un logement</Link>
          </div>
        </aside>

        <main className="order-1 space-y-4 lg:order-2">
          {tab === 'posts' && (
            <>
              <div className="card p-3 sm:p-4">
                <div className="mb-3 flex items-center gap-3">
                  <img src="/images/logo/logo-marque.png" alt="" width={40} height={40} className="h-10 w-10 rounded-full border border-ink-line object-contain" />
                  <Link to={post} className="flex-1 rounded-full bg-ink-bg px-4 py-2.5 text-left text-[15px] text-ink-soft transition hover:bg-ink-line">Vous avez un logement à louer ? Publiez-le avec jusqu'à 4 photos…</Link>
                </div>
                <div className="mb-3 flex gap-2 border-t border-ink-line pt-3"><Link to={post} className="btn-ghost flex-1 text-slate-600"><Camera size={18} className="text-green-600" />Photos</Link><Link to={post} className="btn-ghost flex-1 text-slate-600"><MapPin size={18} className="text-red-500" />Localisation</Link></div>
                <FilterBar value={filters} onChange={setFilters} onSearch={() => { setApplied(filters); setItems(null) }} />
              </div>
              {error && <p className="card p-3 text-sm text-red-600">{error}</p>}
              {items === null ? <><PostSkeleton /><PostSkeleton /></> : items.length === 0 ? (
                <div className="card"><Empty icon={<Search size={36} />} title="Aucune annonce trouvée" hint="Essayez une autre commune ou effacez les filtres." /></div>
              ) : items.map((p) => <PostCard key={p.id} p={p} />)}
              {items && items.length < total && (
                <button onClick={() => load(applied, items.length)} disabled={busy} className="btn-primary mx-auto flex">{busy ? <Loader2 size={16} className="animate-spin" /> : null}Charger plus d'annonces</button>
              )}
            </>
          )}
          {tab === 'photos' && (
            <div className="card p-4"><h2 className="mb-3 text-lg font-bold">Photos</h2>
              {photos.length === 0 ? <Empty icon={<ImageIcon size={36} />} title="Aucune photo pour le moment" /> : (
                <div className="grid grid-cols-3 gap-1.5">{photos.map((i, k) => <Link key={i.pid + k} to={`/annonce/${i.pid}`}><img src={i.url} alt={i.title} loading="lazy" className="aspect-square w-full rounded-md object-cover" /></Link>)}</div>
              )}
            </div>
          )}
          {tab === 'about' && (
            <div className="card space-y-3 p-5 text-sm leading-relaxed">
              <h2 className="text-lg font-bold">À propos de JT-Logement-RDC</h2>
              <p>Une plateforme qui met en relation les propriétaires et les locataires de Kinshasa, en République démocratique du Congo. La consultation des annonces est gratuite et ne demande aucun compte. Payez <b>${PRICES.unlock}</b> une seule fois par annonce pour débloquer l'adresse exacte, le téléphone et le numéro WhatsApp — définitivement.</p>
              <p>Les propriétaires bénéficient de <b>{PRICES.freeListings} publications gratuites au total, valables à vie sur leur compte</b> (elles ne se renouvellent jamais) ; au-delà, chaque annonce coûte <b>${PRICES.publication}</b> pour {PRICES.listingDays} jours. Le paiement se fait par Mobile Money (Airtel Money, Orange Money, M-Pesa) et le déblocage est automatique dès confirmation.</p>
              <Link to="/comment-ca-marche" className="font-semibold text-brand">Comment ça marche →</Link>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
