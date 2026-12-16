import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Clock, Lock, ShieldCheck, XCircle } from 'lucide-react'
import { getProperty, startCheckout, submitToPayFast } from '../lib/api'
import { PRICES } from '../lib/config'
import { zar } from '../lib/format'
import { supabase } from '../lib/supabase'
import { trackEvent } from '../lib/analytics'
import type { Payment, Property } from '../lib/types'
import { ErrorBox, PageSpinner, Spinner } from '../components/ui'
import PostCard from '../components/PostCard'
import { Gift } from 'lucide-react'

export default function Checkout() {
  const { type = '', id = '' } = useParams()
  const kind = type === 'unlock' ? 'unlock' : 'publication'
  const [p, setP] = useState<Property | null | undefined>(undefined)
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [free, setFree] = useState<number | null>(null)
  const nav = useNavigate()
  useEffect(() => { if (kind === 'publication') supabase.rpc('landlord_quota').then(({ data }) => { const q: any = Array.isArray(data) ? data[0] : data; setFree(q ? Math.max(0, Number(q.limit ?? 2) - Number(q.used ?? 0)) : 0) }); else setFree(0) }, [kind])
  useEffect(() => { getProperty(id).then(setP).catch(() => setP(null)) }, [id])
  if (p === undefined) return <PageSpinner />
  if (!p) return <div className="py-20 text-center text-ink-soft">Property not found.</div>

  const amount = kind === 'unlock' ? PRICES.unlock : PRICES.publication
  const useFree = kind === 'publication' && (free ?? 0) > 0
  const publishFree = async () => {
    setBusy(true); setErr(null)
    const { error } = await supabase.rpc('submit_free_listing', { pid: id })
    if (error) {
      if (String(error.message).includes('FREE_LIMIT_REACHED')) { setFree(0); setErr('You have used your 2 free posts this month. You can pay R150 instead.') }
      else setErr(error.message)
      setBusy(false); return
    }
    trackEvent('free_post', { item_category: 'publication' })
    nav('/landlord/listings', { replace: true, state: { submitted: true } })
  }
  const pay = async () => {
    setBusy(true); setErr(null)
    try { const r = await startCheckout(kind, id); submitToPayFast(r.action, r.fields) }
    catch (e: any) { setErr(e.message); setBusy(false) }
  }
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight">Checkout</h1>
      <p className="mt-1 text-sm text-ink-soft">{kind === 'unlock' ? 'Unlock the landlord details for this property.' : 'Preview your listing, accept the conditions and pay to submit it for approval.'}</p>
      <div className="mt-6 grid gap-6 md:grid-cols-[260px_1fr]">
        <PostCard p={p} />
        <div className="card p-5">
          <div className="flex items-baseline justify-between border-b border-ink-line pb-4"><p className="font-medium">{kind === 'unlock' ? 'Unlock landlord details' : `Publish listing (${PRICES.listingDays} days)`}</p><p className="text-2xl font-bold text-brand">{useFree ? 'Free' : zar(amount)}</p></div>
          <ul className="mt-4 space-y-2 text-sm text-slate-700">
            {(kind === 'unlock'
              ? ['Exact address, phone number and WhatsApp', 'Permanent access, even if the ad expires', 'One-time payment, no subscription', 'Connection fee: does not guarantee the property']
              : ['Your listing is reviewed by an administrator', `Visible for ${PRICES.listingDays} days once approved`, 'You can edit, deactivate or renew it later', 'Payment confirmed by the server before anything changes']
            ).map((t) => <li key={t} className="flex items-start gap-2"><CheckCircle2 size={16} className="mt-0.5 text-emerald-600" />{t}</li>)}
          </ul>
          <label className="mt-5 flex items-start gap-2 text-sm text-ink-soft"><input type="checkbox" className="mt-0.5" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>I accept the <Link to="/legal/terms" target="_blank" className="text-brand">Terms</Link> and <Link to="/legal/refunds" target="_blank" className="text-brand">refund conditions</Link>{kind === 'publication' && ', and I consent to my contact details being shown to students who pay to unlock them'}.</span></label>
          <div className="mt-4"><ErrorBox message={err} /></div>
          {useFree && <p className="mt-4 flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800"><Gift size={16} />{free} free post{free === 1 ? '' : 's'} left this month — no payment needed.</p>}
          {useFree
            ? <button onClick={publishFree} disabled={!agree || busy} className="btn-primary mt-4 w-full">{busy ? <Spinner /> : <><Gift size={16} />Publish for free</>}</button>
            : <button onClick={pay} disabled={!agree || busy || free === null} className="btn-primary mt-4 w-full">{busy ? <Spinner /> : <><Lock size={16} />Pay {zar(amount)} securely</>}</button>}
          <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-ink-soft"><ShieldCheck size={14} />Secure payment by PayFast. Card details never touch our servers.</p>
        </div>
      </div>
    </div>
  )
}

export function PaymentReturn() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const pid = params.get('pid') ?? ''
  const cancelled = params.get('cancelled') === '1'
  const [pay, setPay] = useState<Payment | null>(null)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    if (!pid) return
    let stop = false
    const poll = async (n: number) => {
      const { data } = await supabase.from('payments').select('*').eq('id', pid).maybeSingle()
      if (stop) return
      setPay(data as Payment)
      setTries(n)
      if (data?.status === 'pending' && n < 20 && !cancelled) setTimeout(() => poll(n + 1), 2500)
    }
    poll(0)
    return () => { stop = true }
  }, [pid])

  const status = pay?.status
  useEffect(() => {
    if (status === 'paid' && pay) trackEvent('purchase', { transaction_id: pay.id, value: Number(pay.amount), currency: 'ZAR', item_category: pay.type })
  }, [status])
  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      {status === 'paid' ? <CheckCircle2 className="mx-auto text-emerald-600" size={56} /> : status === 'failed' || cancelled ? <XCircle className="mx-auto text-red-500" size={56} /> : <Clock className="mx-auto text-amber-500" size={56} />}
      <h1 className="mt-4 text-2xl font-bold">{status === 'paid' ? 'Payment confirmed' : cancelled ? 'Payment cancelled' : status === 'failed' ? 'Payment failed' : 'Confirming your payment…'}</h1>
      <p className="mt-2 text-sm text-ink-soft">
        {status === 'paid' ? (pay?.type === 'unlock' ? 'The landlord details are now unlocked for this property.' : 'Your listing is now waiting for administrator approval.')
          : cancelled ? 'No money was taken. You can try again at any time.'
          : status === 'failed' ? 'The payment did not go through. You have not been charged.'
          : tries >= 20 ? 'This is taking longer than usual. Your access appears automatically as soon as the bank confirms. You can safely close this page.' : 'We only unlock after PayFast confirms the payment with our server. This usually takes a few seconds.'}
      </p>
      {status === 'pending' && !cancelled && tries < 20 && <div className="mt-5 flex justify-center"><Spinner /></div>}
      <div className="mt-6 flex justify-center gap-2">
        {status === 'paid' && pay?.type === 'unlock' && pay.property_id && <button className="btn-primary" onClick={() => nav(`/property/${pay.property_id}`)}>View contact details</button>}
        {status === 'paid' && pay?.type === 'publication' && <button className="btn-primary" onClick={() => nav('/landlord/listings')}>My listings</button>}
        {(status === 'failed' || cancelled) && pay?.property_id && <button className="btn-primary" onClick={() => nav(pay.type === 'unlock' ? `/checkout/unlock/${pay.property_id}` : `/checkout/publication/${pay.property_id}`)}>Try again</button>}
        <Link to="/" className="btn-outline">Home</Link>
      </div>
    </div>
  )
}
