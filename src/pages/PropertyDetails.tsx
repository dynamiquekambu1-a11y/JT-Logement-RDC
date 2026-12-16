import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { BedDouble, Bath, Bookmark, Calendar, Eye, Flag, ThumbsUp, Lock, MapPin, MessageCircle, Phone, Share2, Sofa, Unlock, Home as HomeIcon } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { getProperty, shareOnce, viewOnce } from '../lib/api'
import { PRICES } from '../lib/config'
import { frError } from '../lib/errors'
import { dateShort, waLink, usd } from '../lib/format'
import type { PrivateInfo, Property } from '../lib/types'
import { ErrorBox, Modal, PageSpinner, StatusPill } from '../components/ui'
import Seo from '../components/Seo'
import Collage, { Lightbox } from '../components/Collage'
import Comments from '../components/Comments'
import { useToast } from '../components/Toast'

const REASONS = ['Annonce fausse ou trompeuse', 'Bien déjà loué ou indisponible', 'Le propriétaire demande de l\'argent en dehors de la plateforme', 'Prix ou photos incorrects', 'Autre']

export default function PropertyDetails() {
  const { id } = useParams()
  const nav = useNavigate()
  const { profile, favorites, toggleFavorite, likedIds, toggleLike } = useAuth()
  const toast = useToast()
  const [delta, setDelta] = useState(0)
  const [p, setP] = useState<Property | null | undefined>(undefined)
  const [priv, setPriv] = useState<PrivateInfo | null>(null)
  const [lb, setLb] = useState<number | null>(null)
  const [report, setReport] = useState(false)
  const [reason, setReason] = useState(REASONS[0])
  const [details, setDetails] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    getProperty(id).then(setP).catch((e) => { setErr(frError(e)); setP(null) })
    viewOnce(id)
  }, [id])
  useEffect(() => {
    if (!id || !profile) { setPriv(null); return }
    supabase.from('property_private').select('*').eq('property_id', id).maybeSingle().then(({ data }) => setPriv((data as PrivateInfo) ?? null))
  }, [id, profile?.id])

  if (p === undefined) return <PageSpinner />
  if (!p) return <div className="mx-auto max-w-md px-4 py-20 text-center"><Seo noindex title="Annonce introuvable" description="Cette annonce n'est plus disponible." /><h2 className="text-xl font-semibold">Annonce introuvable</h2><p className="mt-2 text-ink-soft">{err ?? 'Elle a peut-être expiré ou été retirée.'}</p><Link to="/annonces" className="btn-primary mt-5">Voir les annonces</Link></div>

  const images = p.property_images ?? []
  const liked = likedIds.has(p.id)
  const saved = favorites.has(p.id)
  const isTenant = profile?.role === 'tenant'
  const unlocked = !!priv && (isTenant || profile?.role === 'landlord' || profile?.role === 'admin')
  const owner = !!profile && p.landlord_id === profile.id

  const share = async () => {
    const url = window.location.href
    try { if (navigator.share) await navigator.share({ title: p.title, url }); else { await navigator.clipboard.writeText(url); toast('Lien copié') } shareOnce(p.id) } catch { /* annulé */ }
  }
  const sendReport = async () => {
    if (!profile) return nav('/connexion', { state: { from: `/annonce/${p.id}` } })
    const { error } = await supabase.from('reports').insert({ property_id: p.id, reporter_id: profile.id, reason, details })
    if (error) setErr(frError(error)); else { setMsg('Merci. Notre équipe va examiner cette annonce.'); setReport(false) }
  }

  const place = [p.quartier, p.commune, 'Kinshasa'].filter(Boolean).join(', ')
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <Seo type="article" noindex={p.status !== 'active'} title={`${p.title} – ${p.commune}, Kinshasa`} path={`/annonce/${p.id}`} image={images[0]?.url}
        description={`${p.property_type} à louer à ${place} pour ${usd(p.monthly_rent)}/mois. ${p.bedrooms} chambre(s), ${p.bathrooms} salle(s) de bain${p.furnished ? ', meublé' : ''}${p.landmark ? ', près de ' + p.landmark : ''}. ${p.description.replace(/\s+/g, ' ').slice(0, 110)}`.slice(0, 300)} />
      <div className="mb-4 text-sm text-ink-soft"><Link to="/annonces" className="hover:text-brand">← Retour aux résultats</Link></div>
      {msg && <div className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{msg}</div>}
      <ErrorBox message={err} />
      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        <div>
          <div className="overflow-hidden rounded-2xl"><Collage images={images} title={p.title} onOpen={setLb} /></div>
          {lb !== null && <Lightbox images={images} index={lb} title={p.title} onClose={() => setLb(null)} />}
          <div className="mt-6 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h1>
              <p className="mt-1 flex items-center gap-1.5 text-ink-soft"><MapPin size={15} />{place}</p>
            </div>
            <p className="text-2xl font-bold text-brand">{usd(p.monthly_rent)}<span className="text-sm font-normal text-ink-soft"> / mois</span></p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <button onClick={async () => { if (!profile) return nav('/connexion', { state: { from: `/annonce/${p.id}` } }); const r = await toggleLike(p.id); if (r !== null) setDelta((d) => d + (r ? 1 : -1)) }} className={`btn-outline !py-2 ${liked ? '!border-brand !text-brand' : ''}`}><ThumbsUp size={16} className={liked ? 'fill-brand' : ''} />J'aime · {Math.max(0, p.likes + delta)}</button>
            <button onClick={async () => { if (!profile) return nav('/connexion', { state: { from: `/annonce/${p.id}` } }); const r = await toggleFavorite(p.id); if (r !== null) toast(r ? 'Enregistré' : 'Retiré des favoris') }} className={`btn-outline !py-2 ${saved ? '!border-brand !text-brand' : ''}`}><Bookmark size={16} className={saved ? 'fill-brand' : ''} />{saved ? 'Enregistré' : 'Enregistrer'}</button>
            <button onClick={share} className="btn-outline !py-2"><Share2 size={16} />Partager</button>
            {!owner && <button onClick={() => (profile ? setReport(true) : nav('/connexion', { state: { from: `/annonce/${p.id}` } }))} className="btn-outline !py-2"><Flag size={16} />Signaler</button>}
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[[HomeIcon, 'Type de bien', p.property_type], [BedDouble, 'Chambres', p.bedrooms], [Bath, 'Salles de bain', p.bathrooms], [Sofa, 'Meublé', p.furnished ? 'Oui' : 'Non']].map(([Icon, k, v]: any) => (
              <div key={k} className="card flex items-center gap-3 p-3"><Icon size={18} className="text-brand" /><div><p className="text-[11px] text-ink-soft">{k}</p><p className="text-sm font-semibold">{v}</p></div></div>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-soft">
            <span className="flex items-center gap-1.5"><Calendar size={15} />{p.available_from && new Date(p.available_from) > new Date() ? `Disponible le ${dateShort(p.available_from)}` : 'Disponible maintenant'}</span>
            <span className="flex items-center gap-1.5"><Eye size={15} />{p.views} vue{p.views === 1 ? '' : 's'}</span>
            <span>Publié le {dateShort(p.published_at)}</span>
            {p.landmark && <span>Près de {p.landmark}</span>}
            {owner && <StatusPill status={p.status} />}
          </div>
          <h2 className="mt-8 text-lg font-semibold">À propos de ce logement</h2>
          <p className="mt-2 whitespace-pre-line leading-relaxed text-slate-700">{p.description || 'Aucune description fournie.'}</p>
          <h2 className="mt-8 text-lg font-semibold">Commentaires</h2>
          <div className="card mt-3 overflow-hidden"><Comments propertyId={p.id} /></div>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="card overflow-hidden">
            <div className="flex items-center gap-2 border-b border-ink-line bg-ink-bg px-5 py-3.5 text-sm font-semibold">{unlocked ? <Unlock size={16} className="text-emerald-600" /> : <Lock size={16} className="text-brand" />}Coordonnées du propriétaire</div>
            <div className="space-y-3 p-5">
              {unlocked && priv ? (
                <>
                  <Row k="Adresse exacte" v={priv.exact_address} />
                  <Row k="Numéro de téléphone" v={priv.phone} href={`tel:${priv.phone}`} />
                  <Row k="WhatsApp" v={priv.whatsapp} />
                  <a href={waLink(priv.whatsapp, `Bonjour, je suis intéressé(e) par « ${p.title} » à ${p.commune} que j'ai trouvé sur JT-Logement-RDC.`)} target="_blank" rel="noreferrer" className="btn bg-[#25D366] text-white hover:bg-[#1fb857] w-full"><MessageCircle size={17} />Discuter sur WhatsApp</a>
                  <a href={`tel:${priv.phone}`} className="btn-outline w-full"><Phone size={16} />Appeler le propriétaire</a>
                </>
              ) : (
                <>
                  {['Adresse exacte', 'Numéro de téléphone', 'Contact WhatsApp'].map((k) => <Row key={k} k={k} v="••••••••••••" hint="Masqué jusqu'au paiement" />)}
                  <div className="rounded-lg bg-brand-50 p-3 text-center"><p className="text-xs text-ink-soft">Accès unique</p><p className="text-3xl font-bold text-brand">${PRICES.unlock}</p><p className="text-xs text-ink-soft">Par annonce · sans abonnement</p></div>
                  {p.is_demo ? <p className="rounded-lg bg-amber-50 p-3 text-center text-sm text-amber-700">Annonce de démonstration : les coordonnées ne sont pas en vente.</p>
                    : isTenant ? <button onClick={() => nav(`/paiement/unlock/${p.id}`)} className="btn-primary w-full"><Unlock size={16} />Débloquer les coordonnées — ${PRICES.unlock}</button>
                    : !profile ? <button onClick={() => nav('/connexion', { state: { from: `/annonce/${p.id}` } })} className="btn-primary w-full">Connectez-vous en tant que locataire pour débloquer</button>
                    : <p className="text-center text-sm text-ink-soft">Seuls les comptes locataires peuvent débloquer les coordonnées.</p>}
                  <p className="text-center text-[11px] text-ink-soft">Frais de mise en relation. Cela ne garantit pas que le logement vous sera attribué.</p>
                </>
              )}
            </div>
          </div>
        </aside>
      </div>

      {report && (
        <Modal title="Signaler cette annonce" onClose={() => setReport(false)}>
          <div className="space-y-3">
            <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>{REASONS.map((r) => <option key={r}>{r}</option>)}</select>
            <textarea className="input min-h-24" placeholder="Dites-nous en plus (facultatif)" value={details} onChange={(e) => setDetails(e.target.value)} />
            <button onClick={sendReport} className="btn-danger w-full">Envoyer le signalement</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function Row({ k, v, hint, href }: { k: string; v: string; hint?: string; href?: string }) {
  return (
    <div className="rounded-lg border border-ink-line px-3 py-2.5">
      <p className="text-[11px] text-ink-soft">{k}</p>
      {href ? <a href={href} className="font-semibold text-brand">{v}</a> : <p className="font-semibold tracking-wide">{v}</p>}
      {hint && <p className="text-[11px] text-slate-400">{hint}</p>}
    </div>
  )
}
