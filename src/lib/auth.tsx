import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile } from './types'

interface Ctx {
  session: Session | null
  profile: Profile | null
  isOwner: boolean         // propriétaire principal (SUPER ADMIN / OWNER)
  loading: boolean
  favorites: Set<string>   // annonces enregistrées
  likedIds: Set<string>    // annonces aimées
  toggleFavorite: (propertyId: string) => Promise<boolean | null>
  toggleLike: (propertyId: string) => Promise<boolean | null>
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>
}
const AuthCtx = createContext<Ctx>(null as unknown as Ctx)
export const useAuth = () => useContext(AuthCtx)

export const homeFor = (role?: string) =>
  role === 'admin' ? '/admin' : role === 'landlord' ? '/proprietaire' : role === 'tenant' ? '/locataire' : '/'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [isOwner, setIsOwner] = useState(false)
  const [favorites, setFavorites] = useState<Set<string>>(new Set())
  const [likedIds, setLiked] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)

  const loadProfile = useCallback(async (uid: string | undefined) => {
    if (!uid) { setProfile(null); setIsOwner(false); setFavorites(new Set()); setLiked(new Set()); return }
    const { data } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle()
    const [fav, lk, owner] = await Promise.all([
      supabase.from('favorites').select('property_id'),
      supabase.from('property_likes').select('property_id'),
      // Le statut OWNER est décidé côté serveur (table app_owners), jamais par le profil.
      supabase.rpc('is_owner'),
    ])
    setProfile((data as Profile) ?? null)
    setIsOwner(owner.data === true)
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

  // renvoie le nouvel état (true = activé), ou null en cas d'échec
  const toggle = async (table: 'favorites' | 'property_likes', set: Set<string>, setSet: (s: Set<string>) => void, propertyId: string) => {
    if (!session) return null
    const has = set.has(propertyId)
    const next = new Set(set)
    if (has) next.delete(propertyId); else next.add(propertyId)
    setSet(next)
    const { error } = has
      ? await supabase.from(table).delete().eq('property_id', propertyId)
      : await supabase.from(table).insert({ user_id: session.user.id, property_id: propertyId })
    if (error) { setSet(set); return null }
    return !has
  }

  return (
    <AuthCtx.Provider value={{
      session, profile, isOwner, loading, favorites, likedIds,
      toggleFavorite: (id) => toggle('favorites', favorites, setFavorites, id),
      toggleLike: (id) => toggle('property_likes', likedIds, setLiked, id),
      refreshProfile: () => loadProfile(session?.user.id),
      signOut: async () => { await supabase.auth.signOut(); setProfile(null); setIsOwner(false) },
    }}>
      {children}
    </AuthCtx.Provider>
  )
}
