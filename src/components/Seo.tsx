import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { SITE_NAME, SITE_URL } from '../lib/config'

const DEFAULT_IMAGE = '/images/logo/logo-marque.png'

function setMeta(attr: 'name' | 'property', key: string, content: string | null) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (content === null) { el?.remove(); return }
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el) }
  el.setAttribute('content', content)
}
function setCanonical(href: string | null) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (href === null) { el?.remove(); return }
  if (!el) { el = document.createElement('link'); el.rel = 'canonical'; document.head.appendChild(el) }
  el.href = href
}
const abs = (u: string) => (/^https?:\/\//.test(u) ? u : SITE_URL + (u.startsWith('/') ? u : '/' + u))

/** Titre, description, canonique et Open Graph par page. `noindex` pour les pages privées / inexistantes. */
export default function Seo({ title, description, path, image, noindex = false, type = 'website' }: {
  title: string; description: string; path?: string; image?: string; noindex?: boolean; type?: 'website' | 'article'
}) {
  const { pathname } = useLocation()
  useEffect(() => {
    const full = title.includes(SITE_NAME) ? title : `${title} | ${SITE_NAME}`
    const canonical = abs(path ?? pathname)
    document.title = full
    setMeta('name', 'description', description)
    setMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow')
    setCanonical(noindex ? null : canonical)
    setMeta('property', 'og:title', full)
    setMeta('property', 'og:description', description)
    setMeta('property', 'og:type', type)
    setMeta('property', 'og:url', canonical)
    setMeta('property', 'og:site_name', SITE_NAME)
    setMeta('property', 'og:image', abs(image || DEFAULT_IMAGE))
    setMeta('property', 'og:locale', 'fr_CD')
    setMeta('name', 'twitter:card', 'summary_large_image')
  }, [title, description, path, pathname, image, noindex, type])
  return null
}

const PRIVATE = ['/proprietaire', '/locataire', '/admin', '/paiement', '/connexion', '/inscription', '/mot-de-passe-oublie', '/reinitialiser-mot-de-passe']
export const isPrivatePath = (p: string) => PRIVATE.some((x) => p === x || p.startsWith(x + '/'))

/** Monté une fois dans App : chaque espace privé est en noindex, quelle que soit la page. */
export function PrivateSeo() {
  const { pathname } = useLocation()
  if (!isPrivatePath(pathname)) return null
  return <Seo noindex title="Mon compte" description="Espace privé de JT-Logement-RDC." />
}
