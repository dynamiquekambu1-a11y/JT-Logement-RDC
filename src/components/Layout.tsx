import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Menu, X, LogOut, LayoutDashboard, Home, Search, PlusCircle, Bookmark, User } from 'lucide-react'
import { Logo } from './ui'
import NotificationBell from './NotificationBell'
import { useAuth, homeFor } from '../lib/auth'
import { SITE_NAME, SUPPORT_EMAIL } from '../lib/config'

const pill = ({ isActive }: { isActive: boolean }) =>
  `rounded-full border px-4 py-1.5 text-[13px] font-medium transition ${isActive ? 'border-brand bg-brand text-white' : 'border-ink-line bg-white text-slate-600 hover:bg-ink-bg'}`

export function Avatar({ name }: { name: string }) {
  return <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-100 text-sm font-bold text-brand">{(name || '?').trim().charAt(0).toUpperCase()}</span>
}

export function Navbar() {
  const { profile, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const nav = useNavigate()
  const links: [string, string][] = [['/', 'Home'], ['/browse', 'Rent'], ['/for-landlords', 'Advertise'], ['/how-it-works', 'Guides & Insight']]
  return (
    <header className="sticky top-0 z-40 border-b border-ink-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-2 md:flex">
          {links.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'} className={pill}>{label}</NavLink>)}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          {profile ? (
            <>
              <NotificationBell />
              <Link to={homeFor(profile.role)} className="btn-outline !py-2"><LayoutDashboard size={15} />Dashboard</Link>
              <button onClick={async () => { await signOut(); nav('/') }} className="btn-ghost !p-2" aria-label="Sign out"><LogOut size={17} /></button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn-outline !py-2">Login</Link>
              <Link to="/register" className="btn-primary !py-2">Register</Link>
            </>
          )}
        </div>
        <button className="md:hidden" onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X /> : <Menu />}</button>
      </div>
      {open && (
        <div className="space-y-1 border-t border-ink-line bg-white px-4 py-3 md:hidden">
          {links.map(([to, label]) => <Link key={to} to={to} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-ink-bg">{label}</Link>)}
          <div className="flex gap-2 pt-2">
            {profile ? (
              <>
                <Link to={homeFor(profile.role)} onClick={() => setOpen(false)} className="btn-primary flex-1">Dashboard</Link>
                <button onClick={async () => { await signOut(); setOpen(false); nav('/') }} className="btn-outline">Sign out</button>
              </>
            ) : (
              <>
                <Link to="/login" onClick={() => setOpen(false)} className="btn-outline flex-1">Login</Link>
                <Link to="/register" onClick={() => setOpen(false)} className="btn-primary flex-1">Register</Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  )
}

export function Footer() {
  return (
    <footer className="mt-16 border-t border-ink-line bg-ink-bg">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <div><Logo /><p className="mt-3 max-w-xs text-sm text-ink-soft">Student accommodation marketplace for South Africa. We connect landlords and students; we do not collect rent or manage leases.</p></div>
        <div><p className="mb-3 text-sm font-semibold">Students</p><ul className="space-y-2 text-sm text-ink-soft"><li><Link to="/browse">Browse properties</Link></li><li><Link to="/register">Create account</Link></li><li><Link to="/how-it-works">How it works</Link></li></ul></div>
        <div><p className="mb-3 text-sm font-semibold">Landlords</p><ul className="space-y-2 text-sm text-ink-soft"><li><Link to="/for-landlords">Advertise a property</Link></li><li><Link to="/register?role=landlord">Landlord sign up</Link></li></ul></div>
        <div><p className="mb-3 text-sm font-semibold">Legal & contact</p><ul className="space-y-2 text-sm text-ink-soft"><li><Link to="/legal/terms">Terms & Conditions</Link></li><li><Link to="/legal/privacy">Privacy (POPIA)</Link></li><li><Link to="/legal/refunds">Publication & refund terms</Link></li><li><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></li></ul></div>
      </div>
      <div className="border-t border-ink-line py-4 text-center text-xs text-ink-soft">© {new Date().getFullYear()} {SITE_NAME}. All prices in ZAR.</div>
    </footer>
  )
}

export function MobileNav() {
  const { profile } = useAuth()
  const post = profile?.role === 'landlord' ? '/landlord/listings/new' : '/register?role=landlord'
  const items: [string, string, React.ReactNode][] = [
    ['/', 'Home', <Home size={20} />], ['/browse', 'Search', <Search size={20} />], [post, 'Post', <PlusCircle size={26} />],
    [profile ? '/student/favorites' : '/login', 'Saved', <Bookmark size={20} />], [profile ? homeFor(profile.role) : '/login', profile ? 'Account' : 'Login', <User size={20} />],
  ]
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-ink-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      {items.map(([to, label, icon], i) => (
        <NavLink key={label} to={to} end={to === '/'} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium ${i === 2 ? 'text-brand' : isActive ? 'text-brand' : 'text-slate-500'}`}>{icon}{label}</NavLink>
      ))}
    </nav>
  )
}

export function PublicLayout() {
  const { pathname } = useLocation()
  void pathname
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1 pb-16 md:pb-0"><Outlet /></main>
      <Footer />
      <MobileNav />
    </div>
  )
}

export interface NavItem { to: string; label: string; icon: React.ReactNode; end?: boolean }

export function DashboardLayout({ items, title }: { items: NavItem[]; title: string }) {
  const { profile, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const nav = useNavigate()
  const side = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5"><Logo /></div>
      <p className="px-5 pb-2 pt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{title}</p>
      <nav className="flex-1 space-y-0.5 px-3">
        {items.map((it) => (
          <NavLink key={it.to} to={it.to} end={it.end} onClick={() => setOpen(false)}
            className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${isActive ? 'bg-brand-50 text-brand' : 'text-slate-600 hover:bg-ink-bg'}`}>
            {it.icon}{it.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-ink-line p-3">
        <Link to="/" className="mb-1 block rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-ink-bg">← Marketplace</Link>
        <button onClick={async () => { await signOut(); nav('/') }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-ink-bg"><LogOut size={16} />Sign out</button>
      </div>
    </div>
  )
  return (
    <div className="min-h-screen bg-ink-bg">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-ink-line bg-white lg:block">{side}</aside>
      {open && <div className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden" onClick={() => setOpen(false)}><aside className="h-full w-64 bg-white" onClick={(e) => e.stopPropagation()}>{side}</aside></div>}
      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-ink-line bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button className="lg:hidden" onClick={() => setOpen(true)} aria-label="Menu"><Menu /></button>
            <h1 className="text-lg font-semibold">{title}</h1>
          </div>
          <div className="flex items-center gap-3">
            <NotificationBell />
            <div className="flex items-center gap-2"><Avatar name={profile?.full_name ?? ''} /><div className="hidden text-left sm:block"><p className="text-[13px] font-semibold leading-tight">{profile?.full_name}</p><p className="text-[11px] capitalize text-ink-soft">{profile?.role}</p></div></div>
          </div>
        </header>
        <main className="p-4 sm:p-6"><Outlet /></main>
      </div>
    </div>
  )
}
