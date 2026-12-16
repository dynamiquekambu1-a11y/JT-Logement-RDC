import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import type { Notification } from '../lib/types'
import { dateShort } from '../lib/format'

export default function NotificationBell() {
  const { session } = useAuth()
  const [items, setItems] = useState<Notification[]>([])
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  const load = async () => {
    const { data } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(15)
    setItems((data as Notification[]) ?? [])
  }
  useEffect(() => { if (session) { load(); const t = setInterval(load, 60000); return () => clearInterval(t) } }, [session?.user.id])
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const unread = items.filter((n) => !n.read).length
  const markAll = async () => {
    await supabase.from('notifications').update({ read: true }).eq('read', false)
    load()
  }
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-label="Notifications" className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-ink-line bg-white text-slate-600 hover:bg-ink-bg">
        <Bell size={17} />
        {unread > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">{unread}</span>}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-[4.25rem] z-40 rounded-xl border border-ink-line bg-white shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 sm:max-w-[90vw]">
          <div className="flex items-center justify-between border-b border-ink-line px-4 py-3">
            <p className="text-sm font-semibold">Notifications</p>
            {unread > 0 && <button onClick={markAll} className="text-xs font-medium text-brand">Tout marquer comme lu</button>}
          </div>
          <div className="max-h-80 overflow-auto">
            {items.length === 0 && <p className="px-4 py-8 text-center text-sm text-ink-soft">Aucune notification pour le moment.</p>}
            {items.map((n) => (
              <Link key={n.id} to={n.link && n.link !== '#' ? n.link : '#'} onClick={() => setOpen(false)} className={`block border-b border-ink-line px-4 py-3 last:border-0 hover:bg-ink-bg ${n.read ? '' : 'bg-brand-50/50'}`}>
                <p className="text-sm font-medium">{n.title}</p>
                {n.body && <p className="truncate text-xs text-ink-soft">{n.body}</p>}
                <p className="mt-0.5 text-[11px] text-slate-400">{dateShort(n.created_at)}</p>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
