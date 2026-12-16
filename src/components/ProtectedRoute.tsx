import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth, homeFor } from '../lib/auth'
import { PageSpinner } from './ui'
import type { Role } from '../lib/types'

export default function ProtectedRoute({ roles }: { roles?: Role[] }) {
  const { session, profile, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <PageSpinner />
  if (!session) return <Navigate to="/connexion" state={{ from: loc.pathname + loc.search }} replace />
  if (!profile) return <PageSpinner />
  if (profile.status === 'suspended') {
    return <div className="mx-auto max-w-md px-4 py-20 text-center"><h2 className="text-xl font-semibold">Compte suspendu</h2><p className="mt-2 text-ink-soft">Votre compte a été suspendu. Veuillez contacter le support.</p></div>
  }
  if (roles && !roles.includes(profile.role)) return <Navigate to={homeFor(profile.role)} replace />
  return <Outlet />
}
