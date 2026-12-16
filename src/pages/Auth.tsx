import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Building2, GraduationCap } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { homeFor, useAuth } from '../lib/auth'
import { CITIES, UNIVERSITIES } from '../lib/config'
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
    if (error) setErr(error.message === 'Invalid login credentials' ? 'Incorrect email or password.' : error.message)
    else setDone(true)
  }
  return (
    <Shell title="Welcome back" subtitle="Sign in to your landlord, student or admin account.">
      <form onSubmit={submit} className="space-y-4">
        <ErrorBox message={err} />
        <Field label="Email"><input type="email" required autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><PasswordInput required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <div className="text-right"><Link to="/forgot-password" className="text-sm font-medium text-brand">Forgot password?</Link></div>
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : 'Login'}</button>
      </form>
      <p className="mt-5 text-center text-sm text-ink-soft">New here? <Link to="/register" className="font-medium text-brand">Create an account</Link></p>
    </Shell>
  )
}

export function Register() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const [role, setRole] = useState<Role>(params.get('role') === 'landlord' ? 'landlord' : 'student')
  const [f, setF] = useState({ full_name: '', email: '', phone: '', whatsapp: '', password: '', university: '', city: '', preferred_location: '' })
  const [terms, setTerms] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [checkEmail, setCheckEmail] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null)
    if (f.password.length < 8) return setErr('Password must be at least 8 characters.')
    if (!terms) return setErr('Please accept the Terms and Privacy Policy.')
    setBusy(true)
    const { password, email, ...meta } = f
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { ...meta, role }, emailRedirectTo: window.location.origin } })
    if (error) { setBusy(false); return setErr(error.message) }
    let session = data.session
    if (!session) {
      // accounts are active immediately: sign in right away if the project did not return a session
      const r = await supabase.auth.signInWithPassword({ email, password })
      session = r.data.session
    }
    setBusy(false)
    if (session) nav(role === 'landlord' ? '/landlord' : '/student', { replace: true })
    else setCheckEmail(true)
  }

  if (checkEmail) return <Shell title="Check your email" subtitle="We sent you a confirmation link."><p className="text-sm text-ink-soft">Open the link in the email to activate your account, then <Link to="/login" className="font-medium text-brand">log in</Link>.</p></Shell>
  return (
    <Shell title="Create your account" subtitle="Choose how you will use JT Property Rentals.">
      <div className="mb-5 grid grid-cols-2 gap-2">
        {([['student', GraduationCap, 'Student'], ['landlord', Building2, 'Landlord']] as const).map(([k, Icon, l]) => (
          <button type="button" key={k} onClick={() => setRole(k)} className={`flex items-center justify-center gap-2 rounded-lg border py-3 text-sm font-semibold ${role === k ? 'border-brand bg-brand-50 text-brand' : 'border-ink-line text-slate-600'}`}><Icon size={17} />{l}</button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-4">
        <ErrorBox message={err} />
        <Field label="Full name"><input required className="input" value={f.full_name} onChange={set('full_name')} /></Field>
        <Field label="Email"><input type="email" required className="input" value={f.email} onChange={set('email')} /></Field>
        <Field label="Phone number"><input type="tel" required className="input" placeholder="e.g. 082 123 4567" value={f.phone} onChange={set('phone')} /></Field>
        {role === 'landlord' ? (
          <Field label="WhatsApp number" hint="Shown to students only after they pay R50."><input type="tel" required className="input" value={f.whatsapp} onChange={set('whatsapp')} /></Field>
        ) : (
          <>
            <Field label="University (optional)"><select className="input" value={f.university} onChange={set('university')}><option value="">Select…</option>{UNIVERSITIES.map((u) => <option key={u}>{u}</option>)}</select></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="City"><input required list="cities" className="input" value={f.city} onChange={set('city')} /><datalist id="cities">{CITIES.map((c) => <option key={c} value={c} />)}</datalist></Field>
              <Field label="Preferred location"><input className="input" placeholder="Suburb" value={f.preferred_location} onChange={set('preferred_location')} /></Field>
            </div>
          </>
        )}
        <Field label="Password" hint="At least 8 characters."><PasswordInput required minLength={8} autoComplete="new-password" value={f.password} onChange={set('password')} /></Field>
        <label className="flex items-start gap-2 text-sm text-ink-soft"><input type="checkbox" className="mt-0.5" checked={terms} onChange={(e) => setTerms(e.target.checked)} /><span>I accept the <Link to="/legal/terms" className="text-brand" target="_blank">Terms</Link> and <Link to="/legal/privacy" className="text-brand" target="_blank">Privacy Policy</Link>.</span></label>
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : 'Register'}</button>
      </form>
      <p className="mt-5 text-center text-sm text-ink-soft">Already registered? <Link to="/login" className="font-medium text-brand">Login</Link></p>
    </Shell>
  )
}

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` })
    if (error) setErr(error.message); else setSent(true)
  }
  return (
    <Shell title="Forgot password" subtitle="We will email you a reset link.">
      {sent ? <p className="text-sm text-ink-soft">If an account exists for {email}, a reset link is on its way.</p> : (
        <form onSubmit={submit} className="space-y-4"><ErrorBox message={err} />
          <Field label="Email"><input type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <button className="btn-primary w-full">Send reset link</button></form>
      )}
      <p className="mt-5 text-center text-sm"><Link to="/login" className="font-medium text-brand">Back to login</Link></p>
    </Shell>
  )
}

export function ResetPassword() {
  const nav = useNavigate()
  const [pw, setPw] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pw.length < 8) return setErr('Password must be at least 8 characters.')
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) setErr(error.message); else nav('/login', { replace: true })
  }
  return (
    <Shell title="Choose a new password" subtitle="Open this page from the link in your email.">
      <form onSubmit={submit} className="space-y-4"><ErrorBox message={err} />
        <Field label="New password"><PasswordInput required minLength={8} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <button className="btn-primary w-full">Update password</button></form>
    </Shell>
  )
}
