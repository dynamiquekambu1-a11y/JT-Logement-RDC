import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BadgeCheck, Camera, Home as HomeIcon, Image as ImageIcon, KeyRound, Loader2, MapPin, PlusCircle, Search, Share2, ShieldCheck } from 'lucide-react'
import FilterBar from '../components/FilterBar'
import Seo from '../components/Seo'
import PostCard from '../components/PostCard'
import { Empty } from '../components/ui'
import { useToast } from '../components/Toast'
import { useAuth } from '../lib/auth'
import { filtersToParams, searchProperties, type Filters } from '../lib/api'
import type { Property } from '../lib/types'
import { PRICES } from '../lib/config'

const PAGE = 6

function PostSkeleton() {
  return <div className="card animate-pulse p-4"><div className="flex gap-3"><div className="h-10 w-10 rounded-full bg-ink-bg" /><div className="flex-1 space-y-2"><div className="h-3 w-1/3 rounded bg-ink-bg" /><div className="h-3 w-1/4 rounded bg-ink-bg" /></div></div><div className="mt-4 h-4 w-2/3 rounded bg-ink-bg" /><div className="mt-3 aspect-[4/3] rounded-lg bg-ink-bg" /></div>
}

export default function Home() {
  const nav = useNavigate()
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
    } catch (e: any) { setError(e.message ?? 'Could not load posts'); setItems((p) => p ?? []) }
    finally { setBusy(false) }
  }, [])
  useEffect(() => { load(applied, 0) }, [applied, load])

  const post = profile?.role === 'landlord' ? '/landlord/listings/new' : profile ? '/for-landlords' : '/register?role=landlord'
  const share = async () => {
    const url = window.location.origin
    try { if (navigator.share) await navigator.share({ title: 'JT Property Rentals', url }); else { await navigator.clipboard.writeText(url); toast('Link copied') } } catch { /* cancelled */ }
  }
  const photos = (items ?? []).flatMap((p) => (p.property_images ?? []).map((i) => ({ ...i, pid: p.id, title: p.title })))

  return (
    <div className="bg-ink-bg">
      <Seo title="Student Accommodation in South Africa" path="/" description="Find student rooms, flats and houses near campus across all 9 provinces of South Africa. Browse for free, prices in Rand, and unlock landlord contact details for R50." />
      <div className="bg-white shadow-sm">
        <div className="mx-auto max-w-5xl">
          <div className="relative h-44 overflow-hidden bg-brand-50 sm:h-72 sm:rounded-b-2xl">
            <img src="/photos/house.jpg" alt="" className="h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
          </div>
          <div className="relative px-4 pb-0 sm:px-8">
            <div className="-mt-12 flex flex-col gap-4 sm:-mt-10 sm:flex-row sm:items-end">
              <img src="/logo-square.png" alt="JT Property Rentals" className="h-24 w-24 rounded-full border-4 border-white bg-white object-cover shadow-md sm:h-36 sm:w-36" />
              <div className="flex-1 pb-1">
                <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">JT Property Rentals <BadgeCheck size={22} className="text-brand" /></h1>
                <p className="text-sm text-ink-soft">Student accommodation · Pietermaritzburg & South Africa · {total} post{total === 1 ? '' : 's'}</p>
              </div>
              <div className="flex flex-wrap gap-2 pb-1">
                <Link to="/browse" className="btn-primary"><Search size={16} />Browse</Link>
                <Link to={post} className="btn bg-ink-bg text-ink hover:bg-ink-line"><PlusCircle size={16} />Post</Link>
                <button onClick={share} className="btn bg-ink-bg text-ink hover:bg-ink-line" aria-label="Share page"><Share2 size={16} /></button>
              </div>
            </div>
            <div className="mt-4 flex gap-1 border-t border-ink-line pt-1">
              {([['posts', 'Posts'], ['photos', 'Photos'], ['about', 'About']] as const).map(([k, l]) => (
                <button key={k} onClick={() => setTab(k)} className={`border-b-[3px] px-4 py-3 text-sm font-semibold transition ${tab === k ? 'border-brand text-brand' : 'border-transparent text-ink-soft hover:bg-ink-bg'}`}>{l}</button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-5xl gap-4 px-0 py-4 sm:px-4 lg:grid-cols-[320px_1fr]">
        <aside className="order-2 space-y-4 px-4 sm:px-0 lg:order-1 lg:sticky lg:top-20 lg:self-start">
          <div className="card space-y-3 p-4 text-sm">
            <h2 className="text-lg font-bold">Intro</h2>
            <p className="flex gap-2"><HomeIcon size={18} className="shrink-0 text-ink-soft" />Rooms, flats and houses for students near campus.</p>
            <p className="flex gap-2"><MapPin size={18} className="shrink-0 text-ink-soft" />Scottsville · Pietermaritzburg · Durban · Johannesburg</p>
            <p className="flex gap-2"><KeyRound size={18} className="shrink-0 text-ink-soft" />Unlock the address & phone for R{PRICES.unlock}, once per property.</p>
            <p className="flex gap-2"><ShieldCheck size={18} className="shrink-0 text-ink-soft" />Every ad is reviewed by an administrator.</p>
          </div>
          <div className="card space-y-2 p-4 text-sm">
            <h2 className="text-lg font-bold">Landlords</h2>
            <p className="text-ink-soft">2 free posts every month. After that, R{PRICES.publication} per post for {PRICES.listingDays} days.</p>
            <Link to={post} className="btn-primary w-full">Post a property</Link>
          </div>
        </aside>

        <main className="order-1 space-y-4 lg:order-2">
          {tab === 'posts' && (
            <>
              <div className="card p-3 sm:p-4">
                <div className="mb-3 flex items-center gap-3">
                  <img src="/logo-square.png" alt="" className="h-10 w-10 rounded-full border border-ink-line" />
                  <Link to={post} className="flex-1 rounded-full bg-ink-bg px-4 py-2.5 text-left text-[15px] text-ink-soft transition hover:bg-ink-line">Have a room to rent? Post it with up to 4 photos…</Link>
                </div>
                <div className="mb-3 flex gap-2 border-t border-ink-line pt-3"><Link to={post} className="btn-ghost flex-1 text-slate-600"><Camera size={18} className="text-green-600" />Photos</Link><Link to={post} className="btn-ghost flex-1 text-slate-600"><MapPin size={18} className="text-red-500" />Location</Link></div>
                <FilterBar value={filters} onChange={setFilters} onSearch={() => { setApplied(filters); setItems(null) }} />
              </div>
              {error && <p className="card p-3 text-sm text-red-600">{error}</p>}
              {items === null ? <><PostSkeleton /><PostSkeleton /></> : items.length === 0 ? (
                <div className="card"><Empty icon={<Search size={36} />} title="No posts found" hint="Try another suburb or clear the filters." /></div>
              ) : items.map((p) => <PostCard key={p.id} p={p} />)}
              {items && items.length < total && (
                <button onClick={() => load(applied, items.length)} disabled={busy} className="btn-primary mx-auto flex">{busy ? <Loader2 size={16} className="animate-spin" /> : null}Load more posts</button>
              )}
            </>
          )}
          {tab === 'photos' && (
            <div className="card p-4"><h2 className="mb-3 text-lg font-bold">Photos</h2>
              {photos.length === 0 ? <Empty icon={<ImageIcon size={36} />} title="No photos yet" /> : (
                <div className="grid grid-cols-3 gap-1.5">{photos.map((i, k) => <Link key={i.pid + k} to={`/property/${i.pid}`}><img src={i.url} alt={i.title} loading="lazy" className="aspect-square w-full rounded-md object-cover" /></Link>)}</div>
              )}
            </div>
          )}
          {tab === 'about' && (
            <div className="card space-y-3 p-5 text-sm leading-relaxed">
              <h2 className="text-lg font-bold">About JT Property Rentals</h2>
              <p>A marketplace connecting South African students with landlords. Browsing is free and needs no account. Pay <b>R{PRICES.unlock}</b> once per property to unlock the exact address, phone and WhatsApp number — permanently.</p>
              <p>Landlords get <b>2 free posts per month</b>; extra posts cost <b>R{PRICES.publication}</b> for {PRICES.listingDays} days. Payments are processed securely by PayFast and unlock automatically.</p>
              <Link to="/how-it-works" className="font-semibold text-brand">How it works →</Link>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
