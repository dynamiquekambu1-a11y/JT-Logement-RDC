import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { SITE_NAME, SITE_URL } from '../lib/config'

const DEFAULT_IMAGE = '/logo-square.png'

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

/** Per-page title, description, canonical and Open Graph tags. `noindex` for private / non-existent pages. */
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
    setMeta('property', 'og:locale', 'en_ZA')
    setMeta('name', 'twitter:card', 'summary_large_image')
  }, [title, description, path, pathname, image, noindex, type])
  return null
}

const PRIVATE = ['/landlord', '/student', '/admin', '/checkout', '/payment', '/login', '/register', '/forgot-password', '/reset-password']
export const isPrivatePath = (p: string) => PRIVATE.some((x) => p === x || p.startsWith(x + '/'))

/** Mounted once in App: every private area is noindex, whichever page renders. */
export function PrivateSeo() {
  const { pathname } = useLocation()
  if (!isPrivatePath(pathname)) return null
  return <Seo noindex title="Account" description="Private area of JT Property Rentals." />
}
