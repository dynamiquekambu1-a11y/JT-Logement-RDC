import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Building2, KeyRound } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { homeFor, useAuth } from '../lib/auth'
import { COMMUNES, PRICES } from '../lib/config'
import { ErrorBox, Field, Logo, PasswordInput, Spinner } from '../components/ui'
import type { Role } from '../lib/types'

function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-start justify-center bg-ink-bg px-4 py-10 sm:items-center">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center"><Logo /></div>
        <div className="card p-6 sm:p-8"><h1 className="text-2xl font-bold tracking-tight">{title}</h1><p className="mb-6 mt-1 text-sm text-ink-soft">{subtitle}</p>{children}</div>
      </div>
    </div>
  )
}

export function Login() {
  const { session, profile } = useAuth()
  const nav = useNavigate()
  const loc = useLocation() as { state?: { from?: string } }
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => { if (done && profile) nav(loc.state?.from ?? homeFor(profile.role), { replace: true }) }, [done, profile])
  if (session && profile && !done) return <Navigate to={loc.state?.from ?? homeFor(profile.role)} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) setErr(error.message === 'Invalid login credentials' ? 'E-mail ou mot de passe incorrect.' : error.message)
    else setDone(true)
  }
  return (
    <Shell title="Bon retour !" subtitle="Connectez-vous à votre compte propriétaire, locataire ou administrateur.">
      <form onSubmit={submit} className="space-y-4">
        <ErrorBox message={err} />
        <Field label="E-mail"><input type="email" required autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Mot de passe"><PasswordInput required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <div className="text-right"><Link to="/mot-de-passe-oublie" className="text-sm font-medium text-brand">Mot de passe oublié ?</Link></div>
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : 'Se connecter'}</button>
      </form>
      <p className="mt-5 text-center text-sm text-ink-soft">Nouveau ici ? <Link to="/inscription" className="font-medium text-brand">Créer un compte</Link></p>
    </Shell>
  )
}

export function Register() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const [role, setRole] = useState<Role>(params.get('role') === 'landlord' ? 'landlord' : 'tenant')
  const [f, setF] = useState({ full_name: '', email: '', phone: '', whatsapp: '', password: '', commune: '', preferred_area: '' })
  const [terms, setTerms] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [checkEmail, setCheckEmail] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null)
    if (f.password.length < 8) return setErr('Le mot de passe doit contenir au moins 8 caractères.')
    if (!terms) return setErr('Veuillez accepter les Conditions et la Politique de confidentialité.')
    setBusy(true)
    const { password, email, ...meta } = f
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { ...meta, role }, emailRedirectTo: window.location.origin } })
    if (error) { setBusy(false); return setErr(error.message) }
    let session = data.session
    if (!session) {
      // les comptes sont actifs immédiatement : on se connecte tout de suite si le projet n'a pas renvoyé de session
      const r = await supabase.auth.signInWithPassword({ email, password })
      session = r.data.session
    }
    setBusy(false)
    if (session) nav(role === 'landlord' ? '/proprietaire' : '/locataire', { replace: true })
    else setCheckEmail(true)
  }

  if (checkEmail) return <Shell title="Vérifiez votre e-mail" subtitle="Nous vous avons envoyé un lien de confirmation."><p className="text-sm text-ink-soft">Ouvrez le lien dans l'e-mail pour activer votre compte, puis <Link to="/connexion" className="font-medium text-brand">connectez-vous</Link>.</p></Shell>
  return (
    <Shell title="Créer votre compte" subtitle="Choisissez comment vous allez utiliser JT-Logement-RDC.">
      <div className="mb-5 grid grid-cols-2 gap-2">
        {([['tenant', KeyRound, 'Locataire'], ['landlord', Building2, 'Propriétaire']] as const).map(([k, Icon, l]) => (
          <button type="button" key={k} onClick={() => setRole(k)} className={`flex items-center justify-center gap-2 rounded-lg border py-3 text-sm font-semibold ${role === k ? 'border-brand bg-brand-50 text-brand' : 'border-ink-line text-slate-600'}`}><Icon size={17} />{l}</button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-4">
        <ErrorBox message={err} />
        <Field label="Nom complet"><input required className="input" value={f.full_name} onChange={set('full_name')} /></Field>
        <Field label="E-mail"><input type="email" required className="input" value={f.email} onChange={set('email')} /></Field>
        <Field label="Numéro de téléphone"><input type="tel" required className="input" placeholder="ex. +243 81 234 5678" value={f.phone} onChange={set('phone')} /></Field>
        {role === 'landlord' ? (
          <Field label="Numéro WhatsApp" hint={`Affiché aux locataires uniquement après leur paiement de $${PRICES.unlock}.`}><input type="tel" required className="input" placeholder="ex. +243 81 234 5678" value={f.whatsapp} onChange={set('whatsapp')} /></Field>
        ) : (
          <>
            <Field label="Commune où vous cherchez (Kinshasa)">
              <select required className="input" value={f.commune} onChange={set('commune')}>
                <option value="">Choisir une commune…</option>
                {COMMUNES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Quartier ou zone recherchée (facultatif)"><input className="input" placeholder="ex. Matonge, Golf, UPN…" value={f.preferred_area} onChange={set('preferred_area')} /></Field>
          </>
        )}
        <Field label="Mot de passe" hint="Au moins 8 caractères."><PasswordInput required minLength={8} autoComplete="new-password" value={f.password} onChange={set('password')} /></Field>
        <label className="flex items-start gap-2 text-sm text-ink-soft"><input type="checkbox" className="mt-0.5" checked={terms} onChange={(e) => setTerms(e.target.checked)} /><span>J'accepte les <Link to="/legal/conditions" className="text-brand" target="_blank">Conditions générales</Link> et la <Link to="/legal/confidentialite" className="text-brand" target="_blank">Politique de confidentialité</Link>.</span></label>
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : 'S\'inscrire'}</button>
      </form>
      <p className="mt-5 text-center text-sm text-ink-soft">Déjà inscrit ? <Link to="/connexion" className="font-medium text-brand">Se connecter</Link></p>
    </Shell>
  )
}

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reinitialiser-mot-de-passe` })
    if (error) setErr(error.message); else setSent(true)
  }
  return (
    <Shell title="Mot de passe oublié" subtitle="Nous vous enverrons un lien de réinitialisation par e-mail.">
      {sent ? <p className="text-sm text-ink-soft">Si un compte existe pour {email}, un lien de réinitialisation est en route.</p> : (
        <form onSubmit={submit} className="space-y-4"><ErrorBox message={err} />
          <Field label="E-mail"><input type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <button className="btn-primary w-full">Envoyer le lien</button></form>
      )}
      <p className="mt-5 text-center text-sm"><Link to="/connexion" className="font-medium text-brand">Retour à la connexion</Link></p>
    </Shell>
  )
}

export function ResetPassword() {
  const nav = useNavigate()
  const [pw, setPw] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pw.length < 8) return setErr('Le mot de passe doit contenir au moins 8 caractères.')
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) setErr(error.message); else nav('/connexion', { replace: true })
  }
  return (
    <Shell title="Choisissez un nouveau mot de passe" subtitle="Ouvrez cette page depuis le lien reçu par e-mail.">
      <form onSubmit={submit} className="space-y-4"><ErrorBox message={err} />
        <Field label="Nouveau mot de passe"><PasswordInput required minLength={8} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <button className="btn-primary w-full">Mettre à jour le mot de passe</button></form>
    </Shell>
  )
}
