import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, Eye, EyeOff, Loader2, X } from 'lucide-react'
import { frError } from '../lib/errors'

export function Logo({ className = '', withFlag = true }: { className?: string; withFlag?: boolean }) {
  return (
    <Link to="/" className={`flex items-center gap-2 ${className}`} aria-label="JT Logement RDC — accueil">
      <img
        src="/images/logo/logo-marque.png"
        alt="JT Logement RDC"
        width={36}
        height={36}
        className="h-9 w-9 shrink-0 object-contain"
      />
      <span className="text-[15px] font-bold tracking-tight">JT-<span className="text-brand">Logement</span>-RDC</span>
      {withFlag && (
        <img
          src="/images/rdc/drapeau-rdc.jpg"
          alt="Drapeau de la République démocratique du Congo"
          width={24}
          height={14}
          loading="lazy"
          className="h-3.5 w-auto shrink-0 rounded-[2px] ring-1 ring-black/10"
        />
      )}
    </Link>
  )
}

export const Spinner = ({ className = '' }: { className?: string }) => <Loader2 className={`animate-spin text-brand ${className}`} size={20} />
export const PageSpinner = () => <div className="flex min-h-[40vh] items-center justify-center"><Spinner className="h-7 w-7" /></div>

const PILLS: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700', paid: 'bg-emerald-50 text-emerald-700', unlocked: 'bg-emerald-50 text-emerald-700', resolved: 'bg-emerald-50 text-emerald-700',
  pending: 'bg-amber-50 text-amber-700', draft: 'bg-slate-100 text-slate-600', pending_verification: 'bg-amber-50 text-amber-700', open: 'bg-amber-50 text-amber-700',
  approved: 'bg-blue-50 text-blue-700', refunded: 'bg-violet-50 text-violet-700', dismissed: 'bg-slate-100 text-slate-600',
  rejected: 'bg-red-50 text-red-700', failed: 'bg-red-50 text-red-700', suspended: 'bg-red-50 text-red-700', revoked: 'bg-red-50 text-red-700', expired: 'bg-orange-50 text-orange-700',
}
const STATUS_FR: Record<string, string> = {
  active: 'Actif', paid: 'Payé', unlocked: 'Débloqué', resolved: 'Résolu', pending: 'En attente', draft: 'Brouillon',
  pending_verification: 'À vérifier', open: 'Ouvert', approved: 'Approuvé', refunded: 'Remboursé', dismissed: 'Rejeté',
  rejected: 'Refusé', failed: 'Échoué', suspended: 'Suspendu', revoked: 'Révoqué', expired: 'Expiré',
}
export const StatusPill = ({ status }: { status: string }) => (
  <span className={`pill ${PILLS[status] ?? 'bg-slate-100 text-slate-600'}`}>{STATUS_FR[status] ?? 'Statut inconnu'}</span>
)

export function Empty({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-ink-line bg-white px-6 py-14 text-center">
      {icon && <div className="mb-3 text-slate-300">{icon}</div>}
      <p className="font-semibold">{title}</p>
      {hint && <p className="mt-1 max-w-sm text-sm text-ink-soft">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div className={`max-h-[90vh] w-full overflow-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button onClick={onClose} className="-m-1 rounded-lg p-2 text-ink-soft hover:bg-ink-bg" aria-label="Fermer"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Dropdown({ label, icon, active, children, align = 'left' }: { label: string; icon?: ReactNode; active?: boolean; children: ReactNode; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)}
        className={`flex h-11 w-full items-center gap-2 rounded-lg border bg-white px-3 text-sm ${active ? 'border-brand text-ink' : 'border-ink-line text-slate-600'} hover:border-slate-300`}>
        {icon}<span className="flex-1 truncate text-left">{label}</span><ChevronDown size={15} className="text-slate-400" />
      </button>
      {open && (
        <div className={`absolute z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-ink-line bg-white p-3 shadow-lg ${align === 'right' ? 'right-0' : 'left-0'}`}>
          {children}
          <button type="button" className="btn-primary mt-3 w-full !py-2" onClick={() => setOpen(false)}>Valider</button>
        </div>
      )}
    </div>
  )
}

export function StatCard({ label, value, icon, hint, tone = 'blue' }: { label: string; value: ReactNode; icon: ReactNode; hint?: string; tone?: 'blue' | 'pink' | 'green' | 'amber' }) {
  const tones = { blue: 'bg-blue-50 text-brand', pink: 'bg-pink-50 text-pink-600', green: 'bg-emerald-50 text-emerald-600', amber: 'bg-amber-50 text-amber-600' }
  return (
    <div className="card p-4">
      <div className="flex items-start justify-between">
        <p className="text-[13px] text-ink-soft">{label}</p>
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${tones[tone]}`}>{icon}</span>
      </div>
      <p className="mt-2 text-2xl font-bold tracking-tight">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-soft">{hint}</p>}
    </div>
  )
}

export const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) => (
  <div><label className="label">{label}</label>{children}{hint && <p className="mt-1 text-xs text-ink-soft">{hint}</p>}</div>
)

export const ErrorBox = ({ message }: { message: string | null }) =>
  message ? <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{frError(message)}</div> : null

export function PasswordInput(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input {...props} type={show ? 'text' : 'password'} className={`input !pr-11 ${props.className ?? ''}`} />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} title={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-2 text-slate-400 hover:text-slate-700">
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  )
}
