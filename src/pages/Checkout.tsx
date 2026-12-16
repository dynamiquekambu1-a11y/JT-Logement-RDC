import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Clock, Copy, Lock, MessageCircle, ShieldCheck, Smartphone, XCircle } from 'lucide-react'
import { getProperty, startManualPayment } from '../lib/api'
import { PAYMENT_HOLDER, PAYMENT_NUMBERS, PAYMENT_WHATSAPP, PRICES, SUPPORT_EMAIL } from '../lib/config'
import { frError } from '../lib/errors'
import { usd, waLink } from '../lib/format'
import { supabase } from '../lib/supabase'
import { trackEvent } from '../lib/analytics'
import type { Payment, Property } from '../lib/types'
import { ErrorBox, PageSpinner, Spinner } from '../components/ui'
import PostCard from '../components/PostCard'
import { Gift } from 'lucide-react'
import { useToast } from '../components/Toast'
import { useAuth } from '../lib/auth'

const paymentRef = (id: string) => id.slice(0, 8).toUpperCase()

export default function Checkout() {
  const { type = '', id = '' } = useParams()
  const kind = type === 'unlock' ? 'unlock' : 'publication'
  const [p, setP] = useState<Property | null | undefined>(undefined)
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [free, setFree] = useState<number | null>(null)
  const { isOwner } = useAuth()
  const nav = useNavigate()
  useEffect(() => { if (kind === 'publication') supabase.rpc('landlord_quota').then(({ data }) => { const q: any = Array.isArray(data) ? data[0] : data; if (!q || q.unlimited || q.limit == null) setFree(0); else setFree(Math.max(0, Number(q.limit) - Number(q.used ?? 0))) }); else setFree(0) }, [kind])
  useEffect(() => { getProperty(id).then(setP).catch(() => setP(null)) }, [id])
  if (p === undefined) return <PageSpinner />
  if (!p) return <div className="py-20 text-center text-ink-soft">Annonce introuvable.</div>

  const amount = kind === 'unlock' ? PRICES.unlock : PRICES.publication
  const ownerFree = kind === 'publication' && isOwner
  const useFree = kind === 'publication' && ((free ?? 0) > 0 || ownerFree)
  const publishFree = async () => {
    setBusy(true); setErr(null)
    const { error } = await supabase.rpc('submit_free_listing', { pid: id })
    if (error) {
      if (String(error.message).includes('FREE_LIMIT_REACHED')) { setFree(0); setErr(`Vous avez utilisé vos ${PRICES.freeListings} publications gratuites (offre unique par compte). Vous pouvez payer $${PRICES.publication} à la place.`) }
      else setErr(frError(error))
      setBusy(false); return
    }
    trackEvent('free_post', { item_category: 'publication' })
    nav('/proprietaire/annonces', { replace: true, state: { submitted: true } })
  }
  const pay = async () => {
    if (ownerFree) { await publishFree(); return }
    setBusy(true); setErr(null)
    try { const r = await startManualPayment(kind, id); nav(`/paiement/retour?pid=${r.payment_id}`) }
    catch (e: any) { setErr(frError(e)); setBusy(false) }
  }
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight">Paiement</h1>
      <p className="mt-1 text-sm text-ink-soft">{kind === 'unlock' ? 'Débloquez les coordonnées du propriétaire pour ce logement.' : 'Vérifiez votre annonce, acceptez les conditions et payez pour la soumettre à validation.'}</p>
      <div className="mt-6 grid gap-6 md:grid-cols-[260px_1fr]">
        <PostCard p={p} />
        <div className="card p-5">
          <div className="flex items-baseline justify-between border-b border-ink-line pb-4"><p className="font-medium">{kind === 'unlock' ? 'Débloquer les coordonnées' : `Publier l'annonce (${PRICES.listingDays} jours)`}</p><p className="text-2xl font-bold text-brand">{useFree ? 'Gratuit' : usd(amount)}</p></div>
          {ownerFree && <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800"><b>Compte propriétaire principal :</b> publication gratuite et illimitée, mise en ligne immédiate sans validation ni paiement.</p>}
          <ul className="mt-4 space-y-2 text-sm text-slate-700">
            {(kind === 'unlock'
              ? ['Adresse exacte, numéro de téléphone et WhatsApp', 'Accès permanent, même si l\'annonce expire', 'Paiement unique, sans abonnement', 'Frais de mise en relation : ne garantit pas l\'obtention du logement']
              : ['Votre annonce est vérifiée par un administrateur', `Visible pendant ${PRICES.listingDays} jours une fois approuvée`, 'Vous pouvez la modifier, la désactiver ou la renouveler plus tard', 'Le paiement est confirmé avant toute mise en ligne']
            ).map((t) => <li key={t} className="flex items-start gap-2"><CheckCircle2 size={16} className="mt-0.5 text-emerald-600" />{t}</li>)}
          </ul>
          <label className="mt-5 flex items-start gap-2 text-sm text-ink-soft"><input type="checkbox" className="mt-0.5" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>J'accepte les <Link to="/legal/conditions" target="_blank" className="text-brand">Conditions générales</Link> et les <Link to="/legal/remboursements" target="_blank" className="text-brand">conditions de remboursement</Link>{kind === 'publication' && ', et j\'accepte que mes coordonnées soient montrées aux locataires qui paient pour les débloquer'}.</span></label>
          <div className="mt-4"><ErrorBox message={err} /></div>
          {useFree && !ownerFree && <p className="mt-4 flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800"><Gift size={16} />{free} publication{free === 1 ? '' : 's'} gratuite{free === 1 ? '' : 's'} restante{free === 1 ? '' : 's'} sur {PRICES.freeListings} (une seule fois par compte) — aucun paiement nécessaire.</p>}
          {useFree
            ? <button onClick={publishFree} disabled={!agree || busy} className="btn-primary mt-4 w-full">{busy ? <Spinner /> : <><Gift size={16} />{ownerFree ? 'Publier gratuitement (immédiat)' : 'Publier gratuitement'}</>}</button>
            : <button onClick={pay} disabled={!agree || busy || free === null} className="btn-primary mt-4 w-full">{busy ? <Spinner /> : <><Lock size={16} />Payer {usd(amount)} par Mobile Money</>}</button>}
          {!ownerFree && <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-ink-soft"><ShieldCheck size={14} />Paiement Mobile Money (Airtel Money, Orange Money, M-Pesa). Aucun détail bancaire n'est demandé.</p>}
        </div>
      </div>
    </div>
  )
}

export function PaymentReturn() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const toast = useToast()
  const pid = params.get('pid') ?? ''
  const [pay, setPay] = useState<Payment | null>(null)
  const [tries, setTries] = useState(0)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!pid) { setLoaded(true); return }
    let stop = false
    const poll = async (n: number) => {
      const { data } = await supabase.from('payments').select('*').eq('id', pid).maybeSingle()
      if (stop) return
      setPay((data as Payment) ?? null); setTries(n); setLoaded(true)
      if ((!data || data.status === 'pending') && n < 90) setTimeout(() => poll(n + 1), 4000)
    }
    poll(0)
    return () => { stop = true }
  }, [pid])

  const status = pay?.status
  useEffect(() => {
    if (status === 'paid' && pay) trackEvent('purchase', { transaction_id: pay.id, value: Number(pay.amount), currency: 'USD', item_category: pay.type })
  }, [status])

  if (!loaded) return <PageSpinner />

  if (!pay) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <XCircle className="mx-auto text-red-500" size={56} />
        <h1 className="mt-4 text-2xl font-bold">Paiement introuvable</h1>
        <p className="mt-2 text-sm text-ink-soft">Ce paiement n'existe pas ou n'est plus accessible.</p>
        <Link to="/" className="btn-outline mt-6">Retour à l'accueil</Link>
      </div>
    )
  }

  const ref = paymentRef(pay.id)
  const copy = async (text: string, label: string) => {
    try { await navigator.clipboard.writeText(text); toast(`${label} copié`) } catch { /* ignore */ }
  }

  if (status === 'pending') {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <div className="text-center">
          <Smartphone className="mx-auto text-brand" size={48} />
          <h1 className="mt-3 text-2xl font-bold">Finalisez votre paiement Mobile Money</h1>
          <p className="mt-1 text-sm text-ink-soft">{pay.type === 'unlock' ? 'Déblocage des coordonnées du propriétaire' : `Publication d'annonce (${PRICES.listingDays} jours)`}</p>
        </div>
        <div className="card mt-6 p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg bg-ink-bg p-3">
              <p className="text-xs text-ink-soft">Montant à envoyer</p>
              <div className="flex items-center justify-between gap-2"><p className="text-2xl font-bold text-brand">{usd(pay.amount)}</p><button onClick={() => copy(String(pay.amount), 'Montant')} className="btn-ghost !p-2" aria-label="Copier le montant"><Copy size={15} /></button></div>
            </div>
            <div className="rounded-lg bg-ink-bg p-3">
              <p className="text-xs text-ink-soft">Référence à mentionner</p>
              <div className="flex items-center justify-between gap-2"><p className="text-2xl font-bold tracking-wider">{ref}</p><button onClick={() => copy(ref, 'Référence')} className="btn-ghost !p-2" aria-label="Copier la référence"><Copy size={15} /></button></div>
            </div>
          </div>

          {PAYMENT_NUMBERS.length > 0 ? (
            <>
              <h2 className="mt-5 font-semibold">1. Envoyez {usd(pay.amount)} au numéro {PAYMENT_HOLDER}</h2>
              <div className="mt-2 space-y-2">
                {PAYMENT_NUMBERS.map((n) => (
                  <div key={n.name} className="flex items-center justify-between gap-3 rounded-lg border border-ink-line px-3 py-2.5">
                    <div><p className="text-xs text-ink-soft">{n.name}</p><p className="font-semibold">{n.number}</p></div>
                    <button onClick={() => copy(n.number, n.name)} className="btn-outline !py-1.5 !text-xs"><Copy size={13} />Copier</button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="mt-5 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Les numéros de paiement ne sont pas encore configurés. Contactez le support à <a className="font-semibold" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> en indiquant la référence <b>{ref}</b>.</p>
          )}

          <h2 className="mt-5 font-semibold">2. Mentionnez la référence <span className="text-brand">{ref}</span> dans le motif</h2>
          <p className="mt-1 text-sm text-ink-soft">Sans cette référence, la confirmation peut être retardée.</p>
          <h2 className="mt-4 font-semibold">3. Confirmation</h2>
          <p className="mt-1 text-sm text-ink-soft">Un administrateur vérifie la réception et confirme votre paiement. Cette page se met à jour automatiquement dès que c'est validé — vous pouvez la laisser ouverte.</p>

          {PAYMENT_WHATSAPP && (
            <a href={waLink(PAYMENT_WHATSAPP, `Bonjour, je viens d'effectuer le paiement de ${usd(pay.amount)} (référence ${ref}) sur JT-Logement-RDC.`)} target="_blank" rel="noreferrer" className="btn bg-[#25D366] mt-4 w-full text-white hover:bg-[#1fb857]"><MessageCircle size={17} />Envoyer le reçu sur WhatsApp</a>
          )}
        </div>
        <div className="mt-4 flex items-center justify-center gap-2 text-sm text-ink-soft"><Spinner /><span>En attente de confirmation… {tries > 0 ? `(vérification ${tries + 1})` : ''}</span></div>
        {tries >= 90 && <p className="mt-3 text-center text-sm text-ink-soft">La confirmation prend plus de temps que d'habitude. Votre accès sera activé automatiquement dès validation. Vous pouvez aussi contacter le support avec la référence <b>{ref}</b>.</p>}
        <div className="mt-6 flex justify-center gap-2"><Link to="/" className="btn-outline">Retour à l'accueil</Link></div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      {status === 'paid' ? <CheckCircle2 className="mx-auto text-emerald-600" size={56} /> : status === 'failed' ? <XCircle className="mx-auto text-red-500" size={56} /> : <Clock className="mx-auto text-amber-500" size={56} />}
      <h1 className="mt-4 text-2xl font-bold">{status === 'paid' ? 'Paiement confirmé' : status === 'failed' ? 'Paiement non abouti' : 'Paiement remboursé'}</h1>
      <p className="mt-2 text-sm text-ink-soft">
        {status === 'paid' ? (pay.type === 'unlock' ? 'Les coordonnées du propriétaire sont maintenant débloquées pour ce logement.' : 'Votre annonce est maintenant en attente de validation par un administrateur.')
          : status === 'failed' ? 'Le paiement n\'a pas abouti. Vous n\'avez pas été débité.'
          : 'Ce paiement a été remboursé. Contactez le support pour toute question.'}
      </p>
      <div className="mt-6 flex justify-center gap-2">
        {status === 'paid' && pay.type === 'unlock' && pay.property_id && <button className="btn-primary" onClick={() => nav(`/annonce/${pay.property_id}`)}>Voir les coordonnées</button>}
        {status === 'paid' && pay.type === 'publication' && <button className="btn-primary" onClick={() => nav('/proprietaire/annonces')}>Mes annonces</button>}
        {status === 'failed' && pay.property_id && <button className="btn-primary" onClick={() => nav(pay.type === 'unlock' ? `/paiement/unlock/${pay.property_id}` : `/paiement/publication/${pay.property_id}`)}>Réessayer</button>}
        <Link to="/" className="btn-outline">Accueil</Link>
      </div>
    </div>
  )
}
