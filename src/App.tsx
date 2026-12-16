import { Navigate, Route, Routes } from 'react-router-dom'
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
import { Favorites, StudentDashboard, StudentPayments, Unlocked } from './pages/student/Student'
import { AdminDashboard, AdminSettings, ManagePayments, ManageProperties, ManageReports, ManageUsers } from './pages/admin/Admin'
import { isConfigured } from './lib/supabase'
import Analytics from './components/Analytics'

const ic = (I: any) => <I size={17} />
const landlordNav: NavItem[] = [
  { to: '/landlord', label: 'Dashboard', icon: ic(LayoutDashboard), end: true },
  { to: '/landlord/listings', label: 'My Listings', icon: ic(ListChecks) },
  { to: '/landlord/payments', label: 'Payment History', icon: ic(CreditCard) },
]
const studentNav: NavItem[] = [
  { to: '/student', label: 'Dashboard', icon: ic(LayoutDashboard), end: true },
  { to: '/student/favorites', label: 'My Favorites', icon: ic(Heart) },
  { to: '/student/unlocked', label: 'My Unlocked Properties', icon: ic(KeyRound) },
  { to: '/student/payments', label: 'Purchases', icon: ic(CreditCard) },
]
const adminNav: NavItem[] = [
  { to: '/admin', label: 'Dashboard', icon: ic(LayoutDashboard), end: true },
  { to: '/admin/properties', label: 'Manage Properties', icon: ic(Building2) },
  { to: '/admin/users', label: 'Manage Users', icon: ic(Users) },
  { to: '/admin/payments', label: 'Manage Payments', icon: ic(CreditCard) },
  { to: '/admin/reports', label: 'Reports', icon: ic(Flag) },
  { to: '/admin/settings', label: 'Settings', icon: ic(Settings) },
]

export default function App() {
  return (
    <>
      <Analytics />
      <PrivateSeo />
      {!isConfigured && <div className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">Supabase is not configured. Copy .env.example to .env and set your project URL and key.</div>}
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="browse" element={<Browse />} />
          <Route path="property/:id" element={<PropertyDetails />} />
          <Route path="for-landlords" element={<ForLandlords />} />
          <Route path="how-it-works" element={<HowItWorks />} />
          <Route path="legal/:slug" element={<Legal />} />
          <Route element={<ProtectedRoute roles={['student', 'landlord']} />}>
            <Route path="checkout/:type/:id" element={<Checkout />} />
            <Route path="payment/return" element={<PaymentReturn />} />
          </Route>
        </Route>
        <Route path="login" element={<Login />} />
        <Route path="register" element={<Register />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route path="reset-password" element={<ResetPassword />} />

        <Route element={<ProtectedRoute roles={['landlord']} />}>
          <Route element={<DashboardLayout items={landlordNav} title="Landlord" />}>
            <Route path="landlord" element={<LandlordDashboard />} />
            <Route path="landlord/listings" element={<MyListings />} />
            <Route path="landlord/listings/new" element={<ListingForm />} />
            <Route path="landlord/listings/:id/edit" element={<ListingForm />} />
            <Route path="landlord/payments" element={<LandlordPayments />} />
          </Route>
        </Route>
        <Route element={<ProtectedRoute roles={['student']} />}>
          <Route element={<DashboardLayout items={studentNav} title="Student" />}>
            <Route path="student" element={<StudentDashboard />} />
            <Route path="student/favorites" element={<Favorites />} />
            <Route path="student/unlocked" element={<Unlocked />} />
            <Route path="student/payments" element={<StudentPayments />} />
          </Route>
        </Route>
        <Route element={<ProtectedRoute roles={['admin']} />}>
          <Route element={<DashboardLayout items={adminNav} title="Admin" />}>
            <Route path="admin" element={<AdminDashboard />} />
            <Route path="admin/properties" element={<ManageProperties />} />
            <Route path="admin/users" element={<ManageUsers />} />
            <Route path="admin/payments" element={<ManagePayments />} />
            <Route path="admin/reports" element={<ManageReports />} />
            <Route path="admin/settings" element={<AdminSettings />} />
          </Route>
        </Route>
        <Route path="*" element={<PublicLayout />}><Route path="*" element={<NotFound />} /></Route>
        
      </Routes>
    </>
  )
}
