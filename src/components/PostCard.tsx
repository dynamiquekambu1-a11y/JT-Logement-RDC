import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bath, BedDouble, Bookmark, BadgeCheck, Eye, MapPin, MessageCircle, Share2, ThumbsUp, Sofa } from 'lucide-react'
import type { Property } from '../lib/types'
import { useAuth } from '../lib/auth'
import { shareOnce, viewOnce } from '../lib/api'
import { compact, timeAgo, usd } from '../lib/format'
import Collage, { Lightbox } from './Collage'
import Comments, { Initial } from './Comments'
import { useToast } from './Toast'

export function Avatar({ p, size = 40 }: { p: Property; size?: number }) {
  if (p.is_demo || !p.landlord_id) return <img src="/images/logo/logo-marque.png" alt="" width={size} height={size} style={{ width: size, height: size }} className="shrink-0 rounded-full border border-ink-line object-cover" />
  return <Initial name={p.author_name ?? ''} size={size} />
}

export default function PostCard({ p }: { p: Property }) {
  const { session, favorites, likedIds, toggleFavorite, toggleLike } = useAuth()
  const nav = useNavigate()
  const toast = useToast()
  const [likes, setLikes] = useState(p.likes)
  const [comments, setComments] = useState(p.comments)
  const [shares, setShares] = useState(p.shares)
  const [views, setViews] = useState(p.views)
  const [showComments, setShowComments] = useState(false)
  const [more, setMore] = useState(false)
  const [lb, setLb] = useState<number | null>(null)
  const ref = useRef<HTMLElement>(null)
  const liked = likedIds.has(p.id), saved = favorites.has(p.id)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { if (viewOnce(p.id)) setViews((v) => v + 1); io.disconnect() } }, { threshold: 0.5 })
    io.observe(el)
    return () => io.disconnect()
  }, [p.id])

  const login = () => nav('/connexion', { state: { from: '/' } })
  const like = async () => { if (!session) return login(); const r = await toggleLike(p.id); if (r !== null) setLikes((l) => Math.max(0, l + (r ? 1 : -1))) }
  const save = async () => { if (!session) return login(); const r = await toggleFavorite(p.id); if (r !== null) toast(r ? 'Enregistré dans vos favoris' : 'Retiré des favoris') }
  const share = async () => {
    const url = `${window.location.origin}/annonce/${p.id}`
    try {
      if (navigator.share) await navigator.share({ title: p.title, text: `${p.title} — ${usd(p.monthly_rent)}/mois à ${p.commune}`, url })
      else { await navigator.clipboard.writeText(url); toast('Lien copié') }
      if (shareOnce(p.id)) setShares((s) => s + 1)
    } catch { /* annulé */ }
  }

  const long = p.description.length > 160
  const text = more || !long ? p.description : p.description.slice(0, 160).trimEnd() + '…'
  const btn = (active: boolean) => `flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition active:scale-95 hover:bg-ink-bg ${active ? 'text-brand' : 'text-slate-600'}`
  return (
    <article ref={ref} className="card overflow-hidden">
      <header className="flex items-center gap-3 px-4 pt-4">
        <Avatar p={p} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 truncate text-[15px] font-semibold">{p.author_name || 'Propriétaire'}{(p.is_demo || !p.landlord_id) && <BadgeCheck size={15} className="shrink-0 text-brand" />}</p>
          <p className="flex items-center gap-1 text-xs text-ink-soft">{timeAgo(p.published_at)} · <MapPin size={11} />{p.quartier ? `${p.quartier}, ` : ''}{p.commune}, Kinshasa</p>
        </div>
        <span className="rounded-full bg-brand px-3 py-1 text-sm font-bold text-white">{usd(p.monthly_rent)}<span className="text-[10px] font-medium opacity-80"> /mois</span></span>
      </header>

      <div className="px-4 pb-3 pt-3">
        <Link to={`/annonce/${p.id}`} className="text-[17px] font-bold leading-snug hover:text-brand">{p.title}</Link>
        <p className="mt-1 whitespace-pre-line text-[14px] leading-relaxed text-slate-700">{text} {long && <button onClick={() => setMore(!more)} className="font-semibold text-ink-soft hover:underline">{more ? 'Voir moins' : 'Voir plus'}</button>}</p>
        <div className="mt-2.5 flex flex-wrap gap-2 text-xs text-slate-600">
          <span className="rounded-full bg-ink-bg px-2.5 py-1 font-medium">{p.property_type}</span>
          <span className="flex items-center gap-1 rounded-full bg-ink-bg px-2.5 py-1"><BedDouble size={12} />{p.bedrooms}</span>
          <span className="flex items-center gap-1 rounded-full bg-ink-bg px-2.5 py-1"><Bath size={12} />{p.bathrooms}</span>
          {p.furnished && <span className="flex items-center gap-1 rounded-full bg-ink-bg px-2.5 py-1"><Sofa size={12} />Meublé</span>}
          {p.landmark && <span className="rounded-full bg-ink-bg px-2.5 py-1">Près de {p.landmark}</span>}
        </div>
      </div>

      <Collage images={p.property_images ?? []} title={p.title} onOpen={setLb} />
      {lb !== null && <Lightbox images={p.property_images ?? []} index={lb} title={p.title} onClose={() => setLb(null)} />}

      <div className="flex items-center justify-between px-4 py-2.5 text-[13px] text-ink-soft">
        <span className="flex items-center gap-1.5"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-white"><ThumbsUp size={11} /></span>{compact(likes)}</span>
        <span className="flex items-center gap-3">
          <button onClick={() => setShowComments(!showComments)} className="hover:underline">{compact(comments)} commentaire{comments === 1 ? '' : 's'}</button>
          <span>{compact(shares)} partage{shares === 1 ? '' : 's'}</span>
          <span className="flex items-center gap-1"><Eye size={13} />{compact(views)}</span>
        </span>
      </div>
      <div className="mx-4 flex gap-1 border-y border-ink-line py-1">
        <button onClick={like} className={btn(liked)} aria-pressed={liked}><ThumbsUp size={18} className={liked ? 'fill-brand' : ''} />J'aime</button>
        <button onClick={() => setShowComments(!showComments)} className={btn(showComments)}><MessageCircle size={18} />Commenter</button>
        <button onClick={share} className={btn(false)}><Share2 size={18} />Partager</button>
        <button onClick={save} className={btn(saved)} aria-pressed={saved}><Bookmark size={18} className={saved ? 'fill-brand' : ''} />{saved ? 'Enregistré' : 'Enregistrer'}</button>
      </div>
      <div className="px-4 py-3">
        <Link to={`/annonce/${p.id}`} className="btn-primary w-full">Voir les détails & contacter le propriétaire</Link>
      </div>
      {showComments && <Comments propertyId={p.id} onCount={(d) => setComments((c) => Math.max(0, c + d))} />}
    </article>
  )
}
