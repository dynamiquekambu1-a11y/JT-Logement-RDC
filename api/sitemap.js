// Dynamic sitemap for Google (Vercel serverless function, served at /sitemap.xml).
// Reads only PUBLIC data with the publishable key: the database's own security rules (RLS) already
// hide everything that is not an active, non-expired listing. The same filters are applied here as well.
const SITE = (process.env.VITE_SITE_URL || 'https://jt-property-rentals.vercel.app').replace(/\/$/, '')

const STATIC_PAGES = [
  ['/', 'daily', '1.0'],
  ['/browse', 'daily', '0.9'],
  ['/for-landlords', 'monthly', '0.6'],
  ['/how-it-works', 'monthly', '0.6'],
  ['/legal/terms', 'yearly', '0.3'],
  ['/legal/privacy', 'yearly', '0.3'],
  ['/legal/refunds', 'yearly', '0.3'],
]

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
const url = (loc, { lastmod, changefreq, priority } = {}) =>
  `  <url><loc>${esc(loc)}</loc>${lastmod ? `<lastmod>${esc(lastmod)}</lastmod>` : ''}${changefreq ? `<changefreq>${changefreq}</changefreq>` : ''}${priority ? `<priority>${priority}</priority>` : ''}</url>`

export async function buildSitemap(fetchImpl = fetch, env = process.env, now = new Date()) {
  const base = env.VITE_SUPABASE_URL || env.SUPABASE_URL
  const key = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY
  if (!base || !key) throw new Error('Supabase URL/key not configured')

  const rows = []
  const PAGE = 1000
  for (let from = 0; from < 40000; from += PAGE) {
    const q = `${base}/rest/v1/properties?select=id,city,published_at&status=eq.active&expires_at=gt.${encodeURIComponent(now.toISOString())}&order=published_at.desc`
    const r = await fetchImpl(q, { headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${from}-${from + PAGE - 1}`, 'Range-Unit': 'items' } })
    if (!r.ok) throw new Error(`Supabase responded ${r.status}`)
    const batch = await r.json()
    rows.push(...batch)
    if (batch.length < PAGE) break
  }

  const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : undefined)
  const out = STATIC_PAGES.map(([p, changefreq, priority]) => url(SITE + (p === '/' ? '/' : p), { changefreq, priority, lastmod: p === '/' || p === '/browse' ? day(now) : undefined }))
  // One search page per city that currently has at least one live listing (no thin/empty pages).
  const cities = [...new Set(rows.map((r) => (r.city || '').trim()).filter(Boolean))].sort()
  for (const c of cities) out.push(url(`${SITE}/browse?location=${encodeURIComponent(c)}`, { changefreq: 'daily', priority: '0.7' }))
  for (const r of rows) out.push(url(`${SITE}/property/${r.id}`, { lastmod: day(r.published_at), changefreq: 'weekly', priority: '0.8' }))
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${out.join('\n')}\n</urlset>\n`
}

export default async function handler(req, res) {
  try {
    const xml = await buildSitemap()
    res.setHeader('Content-Type', 'application/xml; charset=utf-8')
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
    res.status(200).send(xml)
  } catch (e) {
    // 503 tells Google to retry later instead of caching an incomplete sitemap.
    res.setHeader('Retry-After', '3600')
    res.setHeader('Cache-Control', 'no-store')
    res.status(503).send('Sitemap temporarily unavailable')
  }
}
