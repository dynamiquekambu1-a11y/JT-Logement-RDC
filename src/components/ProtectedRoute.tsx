import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth, homeFor } from '../lib/auth'
import { PageSpinner } from './ui'
import type { Role } from '../lib/types'

export default function ProtectedRoute({ roles, allowOwner }: { roles?: Role[]; allowOwner?: boolean }) {
  const { session, profile, isOwner, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <PageSpinner />
  if (!session) return <Navigate to="/connexion" state={{ from: loc.pathname + loc.search }} replace />
  if (!profile) return <PageSpinner />
  if (profile.status === 'suspended') {
    return <div className="mx-auto max-w-md px-4 py-20 text-center"><h2 className="text-xl font-semibold">Compte suspendu</h2><p className="mt-2 text-ink-soft">Votre compte a été suspendu. Veuillez contacter le support.</p></div>
  }
  // Le compte OWNER peut accéder à l'espace propriétaire en plus de /admin.
  if (roles && !roles.includes(profile.role) && !(allowOwner && isOwner)) return <Navigate to={homeFor(profile.role)} replace />
  return <Outlet />
}
