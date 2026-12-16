import { Navigate, Route, Routes, useParams } from 'react-router-dom'
import { Building2, CreditCard, Flag, Heart, KeyRound, LayoutDashboard, ListChecks, Settings, Users } from 'lucide-react'
import { DashboardLayout, PublicLayout, type NavItem } from './components/Layout'
import { PrivateSeo } from './components/Seo'
import ProtectedRoute from './components/ProtectedRoute'
import Home from './pages/Home'
import Browse from './pages/Browse'
import PropertyDetails from './pages/PropertyDetails'
import { ForgotPassword, Login, Register, ResetPassword } from './pages/Auth'
import { ForLandlords, HowItWorks, Legal, NotFound } from './pages/Static'
import Checkout, { PaymentReturn } from './pages/Checkout'
import { LandlordDashboard, LandlordPayments, MyListings } from './pages/landlord/Landlord'
import ListingForm from './pages/landlord/ListingForm'
import { Favorites, TenantDashboard, TenantPayments, Unlocked } from './pages/tenant/Tenant'
import { AdminDashboard, AdminSettings, ManagePayments, ManageProperties, ManageReports, ManageUsers } from './pages/admin/Admin'
import { isConfigured } from './lib/supabase'
import Analytics from './components/Analytics'

const ic = (I: any) => <I size={17} />
const landlordNav: NavItem[] = [
  { to: '/proprietaire', label: 'Tableau de bord', icon: ic(LayoutDashboard), end: true },
  { to: '/proprietaire/annonces', label: 'Mes annonces', icon: ic(ListChecks) },
  { to: '/proprietaire/paiements', label: 'Historique des paiements', icon: ic(CreditCard) },
]
const tenantNav: NavItem[] = [
  { to: '/locataire', label: 'Tableau de bord', icon: ic(LayoutDashboard), end: true },
  { to: '/locataire/favoris', label: 'Mes favoris', icon: ic(Heart) },
  { to: '/locataire/debloques', label: 'Logements débloqués', icon: ic(KeyRound) },
  { to: '/locataire/achats', label: 'Mes achats', icon: ic(CreditCard) },
]
const adminNav: NavItem[] = [
  { to: '/admin', label: 'Tableau de bord', icon: ic(LayoutDashboard), end: true },
  { to: '/admin/annonces', label: 'Gérer les annonces', icon: ic(Building2) },
  { to: '/admin/utilisateurs', label: 'Gérer les utilisateurs', icon: ic(Users) },
  { to: '/admin/paiements', label: 'Gérer les paiements', icon: ic(CreditCard) },
  { to: '/admin/signalements', label: 'Signalements', icon: ic(Flag) },
  { to: '/admin/parametres', label: 'Paramètres', icon: ic(Settings) },
]

function OldPropertyRedirect() {
  const { id } = useParams()
  return <Navigate to={id ? `/annonce/${id}` : '/annonces'} replace />
}

export default function App() {
  return (
    <>
      <Analytics />
      <PrivateSeo />
      {!isConfigured && <div className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">Supabase n'est pas configuré. Copiez .env.example vers .env puis renseignez l'URL et la clé anon de votre projet Supabase « JT-Logement-RDC ».</div>}
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="annonces" element={<Browse />} />
          <Route path="annonce/:id" element={<PropertyDetails />} />
          <Route path="proprietaires" element={<ForLandlords />} />
          <Route path="comment-ca-marche" element={<HowItWorks />} />
          <Route path="legal/:slug" element={<Legal />} />
          <Route element={<ProtectedRoute roles={['tenant', 'landlord']} />}>
            <Route path="paiement/:type/:id" element={<Checkout />} />
            <Route path="paiement/retour" element={<PaymentReturn />} />
          </Route>
        </Route>
        <Route path="connexion" element={<Login />} />
        <Route path="inscription" element={<Register />} />
        <Route path="mot-de-passe-oublie" element={<ForgotPassword />} />
        <Route path="reinitialiser-mot-de-passe" element={<ResetPassword />} />

        <Route element={<ProtectedRoute roles={['landlord']} allowOwner />}>
          <Route element={<DashboardLayout items={landlordNav} title="Espace propriétaire" />}>
            <Route path="proprietaire" element={<LandlordDashboard />} />
            <Route path="proprietaire/annonces" element={<MyListings />} />
            <Route path="proprietaire/annonces/nouvelle" element={<ListingForm />} />
            <Route path="proprietaire/annonces/:id/modifier" element={<ListingForm />} />
            <Route path="proprietaire/paiements" element={<LandlordPayments />} />
          </Route>
        </Route>
        <Route element={<ProtectedRoute roles={['tenant']} />}>
          <Route element={<DashboardLayout items={tenantNav} title="Espace locataire" />}>
            <Route path="locataire" element={<TenantDashboard />} />
            <Route path="locataire/favoris" element={<Favorites />} />
            <Route path="locataire/debloques" element={<Unlocked />} />
            <Route path="locataire/achats" element={<TenantPayments />} />
          </Route>
        </Route>
        <Route element={<ProtectedRoute roles={['admin']} />}>
          <Route element={<DashboardLayout items={adminNav} title="Administration" />}>
            <Route path="admin" element={<AdminDashboard />} />
            <Route path="admin/annonces" element={<ManageProperties />} />
            <Route path="admin/utilisateurs" element={<ManageUsers />} />
            <Route path="admin/paiements" element={<ManagePayments />} />
            <Route path="admin/signalements" element={<ManageReports />} />
            <Route path="admin/parametres" element={<AdminSettings />} />
          </Route>
        </Route>
        {/* Anciennes URL anglaises de l'application d'origine : redirections utiles */}
        <Route path="browse" element={<Navigate to="/annonces" replace />} />
        <Route path="property/:id" element={<OldPropertyRedirect />} />
        <Route path="login" element={<Navigate to="/connexion" replace />} />
        <Route path="register" element={<Navigate to="/inscription" replace />} />
        <Route path="*" element={<PublicLayout />}><Route path="*" element={<NotFound />} /></Route>
      </Routes>
    </>
  )
}
