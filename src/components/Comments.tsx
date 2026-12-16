import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Send, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { timeAgo } from '../lib/format'
import type { PostComment } from '../lib/types'
import { Spinner } from './ui'

export const Initial = ({ name, size = 36 }: { name: string; size?: number }) => (
  <span style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand">{(name || '?').trim().charAt(0).toUpperCase()}</span>
)

// Commentaires simples : pas de réponses imbriquées.
export default function Comments({ propertyId, onCount }: { propertyId: string; onCount?: (delta: number) => void }) {
  const { profile } = useAuth()
  const [items, setItems] = useState<PostComment[] | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('property_comments').select('*').eq('property_id', propertyId).order('created_at', { ascending: true }).limit(100)
      .then(({ data }) => setItems((data as PostComment[]) ?? []))
  }, [propertyId])

  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (!profile || !text.trim()) return
    setBusy(true); setErr(null)
    const { data, error } = await supabase.from('property_comments').insert({ property_id: propertyId, user_id: profile.id, body: text.trim() }).select().single()
    setBusy(false)
    if (error) return setErr('Impossible de publier votre commentaire.')
    setItems((cur) => [...(cur ?? []), data as PostComment]); setText(''); onCount?.(1)
  }
  const remove = async (c: PostComment) => {
    const { error } = await supabase.from('property_comments').delete().eq('id', c.id)
    if (!error) { setItems((cur) => (cur ?? []).filter((x) => x.id !== c.id)); onCount?.(-1) }
  }

  return (
    <div className="border-t border-ink-line px-4 py-3">
      {items === null ? <div className="flex justify-center py-3"><Spinner /></div> : (
        <ul className="space-y-3">
          {items.map((c) => (
            <li key={c.id} className="flex gap-2">
              <Initial name={c.author_name} size={32} />
              <div className="min-w-0 flex-1">
                <div className="inline-block max-w-full rounded-2xl bg-ink-bg px-3 py-2"><p className="text-[13px] font-semibold">{c.author_name || 'Utilisateur'}</p><p className="whitespace-pre-line break-words text-sm">{c.body}</p></div>
                <p className="ml-3 mt-0.5 flex items-center gap-3 text-[11px] text-ink-soft">{timeAgo(c.created_at)}{(profile?.id === c.user_id || profile?.role === 'admin') && <button onClick={() => remove(c)} className="flex items-center gap-1 hover:text-red-600"><Trash2 size={11} />Supprimer</button>}</p>
              </div>
            </li>))}
          {!items.length && <li className="py-1 text-center text-sm text-ink-soft">Aucun commentaire pour le moment. Soyez le premier.</li>}
        </ul>
      )}
      {profile ? (
        <form onSubmit={send} className="mt-3 flex items-center gap-2">
          <Initial name={profile.full_name} size={32} />
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Écrire un commentaire…" className="input !rounded-full !bg-ink-bg" />
          <button className="btn-primary !rounded-full !p-2.5" disabled={busy || !text.trim()} aria-label="Envoyer le commentaire">{busy ? <Spinner /> : <Send size={16} />}</button>
        </form>
      ) : <p className="mt-3 text-center text-sm text-ink-soft"><Link to="/connexion" className="font-medium text-brand">Connectez-vous</Link> pour commenter.</p>}
      {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
    </div>
  )
}
