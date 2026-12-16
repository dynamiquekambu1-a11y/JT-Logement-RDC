import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile } from './types'

interface Ctx {
  session: Session | null
  profile: Profile | null
  loading: boolean
  favorites: Set<string>   // saved posts
  likedIds: Set<string>    // liked posts
  toggleFavorite: (propertyId: string) => Promise<boolean | null>
  toggleLike: (propertyId: string) => Promise<boolean | null>
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>
}
const AuthCtx = createContext<Ctx>(null as unknown as Ctx)
export const useAuth = () => useContext(AuthCtx)

export const homeFor = (role?: string) =>
  role === 'admin' ? '/admin' : role === 'landlord' ? '/landlord' : role === 'student' ? '/student' : '/'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [favorites, setFavorites] = useState<Set<string>>(new Set())
  const [likedIds, setLiked] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)

  const loadProfile = useCallback(async (uid: string | undefined) => {
    if (!uid) { setProfile(null); setFavorites(new Set()); setLiked(new Set()); return }
    const { data } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle()
    setProfile((data as Profile) ?? null)
    const [fav, lk] = await Promise.all([supabase.from('favorites').select('property_id'), supabase.from('property_likes').select('property_id')])
    setFavorites(new Set((fav.data ?? []).map((f: any) => f.property_id)))
    setLiked(new Set((lk.data ?? []).map((f: any) => f.property_id)))
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      await loadProfile(data.session?.user.id)
      setLoading(false)
    }).catch(() => setLoading(false))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      setTimeout(() => loadProfile(s?.user.id), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [loadProfile])

  // returns the new state (true = now on), or null when it failed
  const toggle = async (table: 'favorites' | 'property_likes', set: Set<string>, setSet: (s: Set<string>) => void, propertyId: string) => {
    if (!session) return null
    const has = set.has(propertyId)
    const next = new Set(set)
    if (has) next.delete(propertyId); else next.add(propertyId)
    setSet(next)
    const key = table === 'favorites' ? 'student_id' : 'user_id'
    const { error } = has
      ? await supabase.from(table).delete().eq('property_id', propertyId)
      : await supabase.from(table).insert({ [key]: session.user.id, property_id: propertyId })
    if (error) { setSet(set); return null }
    return !has
  }

  return (
    <AuthCtx.Provider value={{
      session, profile, loading, favorites, likedIds,
      toggleFavorite: (id) => toggle('favorites', favorites, setFavorites, id),
      toggleLike: (id) => toggle('property_likes', likedIds, setLiked, id),
      refreshProfile: () => loadProfile(session?.user.id),
      signOut: async () => { await supabase.auth.signOut(); setProfile(null) },
    }}>
      {children}
    </AuthCtx.Provider>
  )
}
