import Seo from '../components/Seo'
import { Link, useParams } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { PRICES, SUPPORT_EMAIL } from '../lib/config'

const LEGAL: Record<string, { title: string; body: string[] }> = {
  conditions: { title: 'Conditions générales d\'utilisation', body: [
    'JT-Logement-RDC est une plateforme en ligne qui met en relation des propriétaires et des locataires à Kinshasa, en République démocratique du Congo. Nous ne possédons, ne gérons et ne louons aucun logement, nous n\'encaissons pas les loyers ni les cautions et nous ne sommes pas partie à un quelconque bail.',
    `Les propriétaires paient $${PRICES.publication} pour publier une annonce pendant ${PRICES.listingDays} jours, sous réserve de validation par un administrateur. Chaque compte propriétaire dispose de ${PRICES.freeListings} publications gratuites AU TOTAL, pour toute la durée de vie du compte : elles ne se renouvellent jamais (ni chaque mois, ni après une déconnexion). Une fois ces ${PRICES.freeListings} gratuités utilisées, toute nouvelle publication est payante. Les locataires paient $${PRICES.unlock} une seule fois par annonce pour débloquer les coordonnées du propriétaire. Les frais de déblocage sont des frais de mise en relation et ne garantissent pas que le logement sera disponible ou attribué.`,
    'Les propriétaires doivent fournir des informations exactes et disposer du droit de louer le logement. Les annonces frauduleuses, trompeuses ou dangereuses peuvent être retirées et l\'accès correspondant suspendu.',
    'Ce texte est un modèle et doit être relu par un professionnel du droit avant la mise en ligne.',
  ] },
  confidentialite: { title: 'Politique de confidentialité', body: [
    'Nous traitons vos données personnelles (nom, e-mail, téléphone, WhatsApp, commune, quartier recherché) pour faire fonctionner la plateforme, traiter les paiements et prévenir la fraude, conformément à la Loi n° 18/017 du 22 mai 2019 relative à la protection des données à caractère personnel en République démocratique du Congo.',
    'Un propriétaire accepte que l\'adresse exacte, le numéro de téléphone et le numéro WhatsApp d\'une annonce soient communiqués aux locataires qui paient les frais de déblocage. Les détails de paiement Mobile Money sont traités par nos soins et ne sont jamais revendus.',
    'Avec votre consentement, nous utilisons Google Analytics pour mesurer l\'usage anonyme du site. Vous pouvez refuser la bannière des cookies, le site fonctionne de la même manière.',
    'Vous pouvez demander l\'accès, la rectification ou la suppression de vos informations en nous contactant à ' + SUPPORT_EMAIL + '.',
    'Ce texte est un modèle et doit être relu par un professionnel du droit avant la mise en ligne.',
  ] },
  remboursements: { title: 'Publication & remboursements', body: [
    `La publication ($${PRICES.publication}) couvre ${PRICES.listingDays} jours de visibilité une fois l'annonce approuvée. Si une annonce est refusée pour des raisons qui ne sont pas imputables au propriétaire, un remboursement peut être accordé.`,
    `Les frais de déblocage ($${PRICES.unlock}) peuvent être remboursés lorsqu'une annonce s'avère frauduleuse ou que le logement était déjà indisponible. Les remboursements sont décidés par un administrateur et peuvent entraîner la révocation de l'accès aux coordonnées.`,
    'Ce texte est un modèle et doit être relu par un professionnel du droit avant la mise en ligne.',
  ] },
}

export function Legal() {
  const { slug = '' } = useParams()
  const page = LEGAL[slug]
  if (!page) return <div className="mx-auto max-w-2xl px-4 py-16 text-center"><Seo noindex title="Page introuvable" description="Cette page n'existe pas." />Page introuvable.</div>
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <Seo title={page.title} path={`/legal/${slug}`} description={`${page.title} de JT-Logement-RDC, la plateforme de logement à Kinshasa (RDC).`} />
      <h1 className="text-3xl font-bold tracking-tight">{page.title}</h1>
      <div className="mt-6 space-y-4 leading-relaxed text-slate-700">{page.body.map((b, i) => <p key={i}>{b}</p>)}</div>
    </div>
  )
}

export function ForLandlords() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <Seo title="Publier un logement à Kinshasa" path="/proprietaires" description={`Publiez votre chambre, appartement, studio ou maison à Kinshasa. ${PRICES.freeListings} annonces gratuites au total par compte (à vie), puis $${PRICES.publication} par annonce pour ${PRICES.listingDays} jours.`} />
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Touchez des locataires à Kinshasa</h1>
      <p className="mt-3 max-w-2xl text-ink-soft">Publiez votre chambre, appartement, studio ou maison pour un prix fixe. Les locataires consultent les annonces gratuitement et paient seulement lorsqu'ils veulent vos coordonnées.</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="card p-6"><p className="text-sm text-ink-soft">Publication</p><p className="text-4xl font-bold text-brand">${PRICES.publication}</p><p className="text-sm text-ink-soft">par annonce · {PRICES.listingDays} jours</p></div>
        <div className="card p-6"><p className="text-sm text-ink-soft">Vos coûts ensuite</p><p className="text-4xl font-bold">$0</p><p className="text-sm text-ink-soft">Aucune commission, aucun loyer encaissé</p></div>
      </div>
      <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">Bonus : vos <b>{PRICES.freeListings} premières annonces sont gratuites, une fois pour toutes</b> (au total par compte, sans renouvellement mensuel). Au-delà, la publication coûte ${PRICES.publication} pour {PRICES.listingDays} jours.</p>
      <ul className="mt-8 space-y-3">{['Créer un compte propriétaire', 'Ajouter photos, loyer, commune, quartier et disponibilité', `Publier gratuitement (${PRICES.freeListings} annonces maximum au total) ou payer $${PRICES.publication}`, 'Un administrateur valide l\'annonce, puis elle est en ligne', 'Suivez les vues, les mentions J\'aime et les déblocages dans votre tableau de bord'].map((t) => (
        <li key={t} className="flex items-start gap-2"><CheckCircle2 size={18} className="mt-0.5 text-brand" />{t}</li>))}</ul>
      <Link to="/inscription?role=landlord" className="btn-primary mt-8">Créer un compte propriétaire</Link>
    </div>
  )
}

export function HowItWorks() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <Seo title="Comment ça marche" path="/comment-ca-marche" description={`Consultez les logements à Kinshasa gratuitement, payez $${PRICES.unlock} une fois par annonce pour débloquer l'adresse et le téléphone, puis contactez le propriétaire sur WhatsApp.`} />
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Comment ça marche</h1>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="card p-6"><h2 className="font-semibold">Pour les locataires</h2><ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-700"><li>Parcourez et filtrez les logements gratuitement.</li><li>Enregistrez vos favoris et partagez les annonces.</li><li>Débloquez l'adresse, le téléphone et WhatsApp pour ${PRICES.unlock}.</li><li>Contactez le propriétaire et organisez une visite.</li></ol></div>
        <div className="card p-6"><h2 className="font-semibold">Pour les propriétaires</h2><ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-700"><li>Créez votre compte.</li><li>Complétez votre annonce avec des photos.</li><li>Publiez gratuitement ({PRICES.freeListings} annonces au total et à vie), puis ${PRICES.publication} par annonce.</li><li>Gérez, renouvelez ou désactivez depuis votre tableau de bord.</li></ol></div>
      </div>
      <div className="mt-8 space-y-2 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
        <p><b>Conseil sécurité :</b> ne payez jamais de loyer ni de caution avant d'avoir visité le logement. Signalez toute annonce suspecte avec le bouton Signaler.</p>
        <p><b>Paiement :</b> les frais se règlent par Mobile Money (Airtel Money, Orange Money, M-Pesa). Après votre paiement, un administrateur confirme la transaction et l'accès est débloqué automatiquement.</p>
      </div>
    </div>
  )
}

export const NotFound = () => (
  <div className="mx-auto max-w-md px-4 py-24 text-center"><Seo noindex title="Page introuvable" description="Cette page n'existe pas." /><p className="text-6xl font-bold text-brand">404</p><p className="mt-2 text-ink-soft">Cette page n'existe pas.</p><Link to="/" className="btn-primary mt-6">Retour à l'accueil</Link></div>
)
