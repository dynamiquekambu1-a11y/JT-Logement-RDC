// Plan de site dynamique pour Google (fonction serverless Vercel, servie sur /sitemap.xml).
// - Ne lit que les données PUBLIQUES avec la clé publique (anon/publishable) : les règles de sécurité (RLS)
//   masquent déjà tout ce qui n'est pas une annonce active et non expirée ; les mêmes filtres sont appliqués ici.
// - Répond TOUJOURS HTTP 200 en application/xml. Si Supabase est injoignable ou mal configuré, le plan de site
//   « dégradé » (pages publiques fixes) est servi sans cache (Cache-Control: no-store) pour que Google ne reçoive jamais d'erreur.
// - Diagnostic sans secret : /sitemap.xml?debug=1 indique le mode (full|static) et la cause, jamais les valeurs des clés.
const SITE = (process.env.VITE_SITE_URL || 'https://jt-logement-rdc.vercel.app').replace(/\/$/, '')

// Uniquement des pages publiques et indexables (jamais /admin, /proprietaire, /locataire, /paiement, /connexion…).
const STATIC_PAGES = [
  ['/', 'daily', '1.0'],
  ['/annonces', 'daily', '0.9'],
  ['/proprietaires', 'monthly', '0.6'],
  ['/comment-ca-marche', 'monthly', '0.6'],
  ['/legal/conditions', 'yearly', '0.3'],
  ['/legal/confidentialite', 'yearly', '0.3'],
  ['/legal/remboursements', 'yearly', '0.3'],
]

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
const url = (loc, { lastmod, changefreq, priority } = {}) =>
  `  <url><loc>${esc(loc)}</loc>${lastmod ? `<lastmod>${esc(lastmod)}</lastmod>` : ''}${changefreq ? `<changefreq>${changefreq}</changefreq>` : ''}${priority ? `<priority>${priority}</priority>` : ''}</url>`
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : undefined)
const wrap = (items) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items.join('\n')}\n</urlset>\n`
const staticItems = (now) => STATIC_PAGES.map(([p, changefreq, priority]) => url(SITE + (p === '/' ? '/' : p), { changefreq, priority, lastmod: p === '/' || p === '/annonces' ? day(now) : undefined }))

// Accepte les noms de variables courants (le site utilise VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).
export function readConfig(env = process.env) {
  const base = env.VITE_SUPABASE_URL || env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL
  const key = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  return { base: base ? String(base).trim().replace(/\/$/, '') : '', key: key ? String(key).trim() : '' }
}

export function buildStaticSitemap(now = new Date()) {
  return wrap(staticItems(now))
}

export async function buildSitemap(fetchImpl = fetch, env = process.env, now = new Date()) {
  const { base, key } = readConfig(env)
  if (!base || !key) throw new Error('missing_supabase_config')

  const rows = []
  const PAGE = 1000
  for (let from = 0; from < 40000; from += PAGE) {
    const q = `${base}/rest/v1/properties?select=id,commune,published_at&status=eq.active&expires_at=gt.${encodeURIComponent(now.toISOString())}&order=published_at.desc`
    const r = await fetchImpl(q, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${from}-${from + PAGE - 1}`, 'Range-Unit': 'items' },
      signal: AbortSignal.timeout(8000),
    })
    if (!r.ok) throw new Error(`supabase_http_${r.status}`)
    const batch = await r.json()
    if (!Array.isArray(batch)) throw new Error('supabase_bad_payload')
    rows.push(...batch)
    if (batch.length < PAGE) break
  }

  const out = staticItems(now)
  // Une page de recherche par commune de Kinshasa ayant au moins une annonce en ligne (pas de pages vides).
  const communes = [...new Set(rows.map((r) => (r.commune || '').trim()).filter(Boolean))].sort()
  for (const c of communes) out.push(url(`${SITE}/annonces?location=${encodeURIComponent(c)}`, { changefreq: 'daily', priority: '0.7' }))
  for (const r of rows) out.push(url(`${SITE}/annonce/${r.id}`, { lastmod: day(r.published_at), changefreq: 'weekly', priority: '0.8' }))
  return wrap(out)
}

const reasonOf = (e) => {
  const m = e && e.message ? String(e.message) : ''
  if (/^(missing_supabase_config|supabase_http_\d+|supabase_bad_payload)$/.test(m)) return m
  if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) return 'supabase_timeout'
  return 'supabase_unreachable'
}

export default async function handler(req, res) {
  let xml, mode = 'full', reason = null
  try {
    xml = await buildSitemap()
  } catch (e) {
    mode = 'static'; reason = reasonOf(e)
    xml = buildStaticSitemap()
    console.error('[sitemap] mode dégradé :', reason)
  }

  if (req && req.query && String(req.query.debug) === '1') {
    const { base, key } = readConfig()
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.status(200).send(JSON.stringify({ mode, reason, supabaseUrlConfigured: Boolean(base), supabaseKeyConfigured: Boolean(key), siteUrl: SITE, urls: (xml.match(/<url>/g) || []).length }))
    return
  }

  res.setHeader('Content-Type', 'application/xml; charset=utf-8')
  res.setHeader('X-Sitemap-Mode', mode)
  res.setHeader('Cache-Control', mode === 'full' ? 'public, s-maxage=3600, stale-while-revalidate=86400' : 'no-store')
  res.status(200).send(xml)
}
