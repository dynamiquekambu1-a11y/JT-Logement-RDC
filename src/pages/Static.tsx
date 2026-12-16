import Seo from '../components/Seo'
import { Link, useParams } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { PRICES, SUPPORT_EMAIL } from '../lib/config'

const LEGAL: Record<string, { title: string; body: string[] }> = {
  terms: { title: 'Terms & Conditions', body: [
    'JT Property Rentals is an online marketplace that connects landlords and students. We do not own, manage or rent out any property, we do not collect monthly rent and we are not a party to any lease.',
    `Landlords pay R${PRICES.publication} to publish a listing for ${PRICES.listingDays} days, subject to administrator approval. Students pay R${PRICES.unlock} once per property to unlock the landlord's contact details. The unlock fee is a connection fee and does not guarantee that a property will be available or rented.`,
    'Landlords must provide accurate information and have the right to let the property. Listings that are fraudulent, misleading or unsafe may be removed and the related access suspended.',
    'This is template text and must be reviewed by a legal professional before launch.',
  ] },
  privacy: { title: 'Privacy Policy (POPIA)', body: [
    'We process personal information (name, email, phone, WhatsApp, city) to run the marketplace, process payments and prevent fraud, in line with the Protection of Personal Information Act (POPIA).',
    'A landlord consents to the disclosure of the exact address, phone and WhatsApp number of a listing to students who pay the unlock fee. Card and bank details are handled by our payment provider and are never stored by us.',
    'With your consent we use Google Analytics to measure anonymous site usage. You can decline the cookie banner and the site works the same.',
    'You may ask to access, correct or delete your information by contacting ' + SUPPORT_EMAIL + '.',
    'This is template text and must be reviewed by a legal professional before launch.',
  ] },
  refunds: { title: 'Publication & refund terms', body: [
    `Publication (R${PRICES.publication}) covers ${PRICES.listingDays} days of visibility once approved. If a listing is rejected for reasons that are not the landlord's fault, a refund may be issued.`,
    `Unlock fees (R${PRICES.unlock}) may be refunded when a listing is proven fraudulent or the property was already unavailable. Refunds are decided by an administrator and may revoke access to the contact details.`,
    'This is template text and must be reviewed by a legal professional before launch.',
  ] },
}

export function Legal() {
  const { slug = '' } = useParams()
  const page = LEGAL[slug]
  if (!page) return <div className="mx-auto max-w-2xl px-4 py-16 text-center"><Seo noindex title="Page not found" description="This page does not exist." />Page not found.</div>
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <Seo title={page.title} path={`/legal/${slug}`} description={`${page.title} for JT Property Rentals, the student accommodation marketplace in South Africa.`} />
      <h1 className="text-3xl font-bold tracking-tight">{page.title}</h1>
      <div className="mt-6 space-y-4 leading-relaxed text-slate-700">{page.body.map((b, i) => <p key={i}>{b}</p>)}</div>
    </div>
  )
}

export function ForLandlords() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <Seo title="Advertise your student property" path="/for-landlords" description="List your room, flat or house for students in South Africa. 2 free posts every month, then R150 per post for 30 days." />
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Reach students looking for a place</h1>
      <p className="mt-3 max-w-2xl text-ink-soft">Publish your room, flat or house for a flat fee. Students search for free, and pay only when they want your contact details.</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="card p-6"><p className="text-sm text-ink-soft">Publication</p><p className="text-4xl font-bold text-brand">R{PRICES.publication}</p><p className="text-sm text-ink-soft">per listing · {PRICES.listingDays} days</p></div>
        <div className="card p-6"><p className="text-sm text-ink-soft">Your costs after that</p><p className="text-4xl font-bold">R0</p><p className="text-sm text-ink-soft">No commission, no rent collected</p></div>
      </div>
      <ul className="mt-8 space-y-3">{['Create a landlord account', 'Add photos, price, suburb and availability', 'Preview your listing and pay R150', 'An administrator approves it, then it goes live', 'Track views, likes and contact unlocks in your dashboard'].map((t) => (
        <li key={t} className="flex items-start gap-2"><CheckCircle2 size={18} className="mt-0.5 text-brand" />{t}</li>))}</ul>
      <Link to="/register?role=landlord" className="btn-primary mt-8">Create landlord account</Link>
    </div>
  )
}

export function HowItWorks() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <Seo title="How it works" path="/how-it-works" description="Browse student accommodation for free, pay R50 once per property to unlock the address and phone number, and contact the landlord on WhatsApp." />
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">How it works</h1>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="card p-6"><h2 className="font-semibold">For students</h2><ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-700"><li>Browse and filter properties for free.</li><li>Save favourites and share listings.</li><li>Unlock the address, phone and WhatsApp for R{PRICES.unlock}.</li><li>Contact the landlord and arrange a viewing.</li></ol></div>
        <div className="card p-6"><h2 className="font-semibold">For landlords</h2><ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-700"><li>Create your account.</li><li>Complete your listing with photos.</li><li>Pay R{PRICES.publication} and wait for approval.</li><li>Manage, renew or deactivate from your dashboard.</li></ol></div>
      </div>
      <p className="mt-8 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Safety tip: never pay rent or deposits before seeing the property. Report suspicious listings with the Report button.</p>
    </div>
  )
}

export const NotFound = () => (
  <div className="mx-auto max-w-md px-4 py-24 text-center"><Seo noindex title="Page not found" description="This page does not exist." /><p className="text-6xl font-bold text-brand">404</p><p className="mt-2 text-ink-soft">This page does not exist.</p><Link to="/" className="btn-primary mt-6">Go home</Link></div>
)
