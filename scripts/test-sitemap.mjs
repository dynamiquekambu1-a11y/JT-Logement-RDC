// Tests du plan de site : node scripts/test-sitemap.mjs  (aucun réseau, Supabase simulé)
import assert from 'node:assert/strict'
import handler, { buildSitemap, buildStaticSitemap, readConfig } from '../api/sitemap.js'

const ENV = { VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'public-key' }
const rows = (n, commune = 'Gombe') => Array.from({ length: n }, (_, i) => ({ id: `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`, commune, published_at: '2026-12-01T10:00:00Z' }))
const ok = (data, status = 200) => ({ ok: status < 300, status, json: async () => data })
const PRIVATE = ['/admin', '/proprietaire', '/locataire', '/paiement', '/connexion', '/inscription', '/mot-de-passe-oublie', '/reinitialiser-mot-de-passe']
const isPrivate = (loc) => { const path = new URL(loc.replace(/&apos;/g, "'")).pathname; return PRIVATE.some((p) => path === p || path.startsWith(p + '/')) }
const locs = (xml) => [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1])
const wellFormed = (xml) => { assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">\n[\s\S]*<\/urlset>\n$/); const o = (xml.match(/<url>/g) || []).length, c = (xml.match(/<\/url>/g) || []).length; assert.equal(o, c); assert.ok(!/[<>&](?![a-z#]+;|\/?[a-z])/i.test(xml.replace(/<[^>]+>/g, ''))) }
const mkRes = () => { const r = { headers: {}, code: null, body: null, setHeader(k, v) { r.headers[k.toLowerCase()] = v }, status(c) { r.code = c; return r }, send(b) { r.body = b; return r } }; return r }
const withEnv = async (env, fn) => { const keep = { ...process.env }; for (const k of Object.keys(process.env)) if (/SUPABASE|VITE_SITE/.test(k)) delete process.env[k]; Object.assign(process.env, env); try { return await fn() } finally { for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k]; Object.assign(process.env, keep) } }
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok  -', name) }

await t('mode complet : accueil, communes, annonces ; XML valide ; aucune page privée', async () => {
  const data = [...rows(2, 'Gombe'), ...rows(1, "N'Djili"), { id: 'a1111111-1111-1111-1111-111111111111', commune: 'Mont-Ngafula', published_at: null }]
  const xml = await buildSitemap(async () => ok(data), ENV, new Date('2026-12-20T00:00:00Z'))
  wellFormed(xml)
  const L = locs(xml)
  assert.ok(L.includes('https://jt-logement-rdc.vercel.app/'))
  assert.ok(L.includes('https://jt-logement-rdc.vercel.app/annonces'))
  assert.ok(L.some((u) => u.endsWith('/annonces?location=Gombe')))
  assert.ok(L.some((u) => u.includes('location=N&apos;Djili')))          // apostrophe échappée en XML
  assert.equal(L.filter((u) => u.includes('/annonce/')).length, 4)
  assert.ok(!L.some(isPrivate), 'page privée présente'); assert.ok(L.some((u) => u.endsWith('/proprietaires')), '/proprietaires (publique) doit être listée')
})
await t('pagination : plus de 1000 annonces = plusieurs requêtes', async () => {
  let calls = 0
  const xml = await buildSitemap(async (u, o) => { calls++; return ok(calls === 1 ? rows(1000) : rows(5)) }, ENV)
  assert.equal(calls, 2); wellFormed(xml); assert.equal(locs(xml).filter((u) => u.includes('/annonce/')).length, 1005)
})
await t('requête Supabase : filtre actif + non expiré, clé publique uniquement', async () => {
  let seen
  await buildSitemap(async (u, o) => { seen = { u, o }; return ok([]) }, ENV)
  assert.match(seen.u, /status=eq\.active/); assert.match(seen.u, /expires_at=gt\./); assert.equal(seen.o.headers.apikey, 'public-key')
})
await t('noms de variables alternatifs acceptés', () => { assert.deepEqual(readConfig({ SUPABASE_URL: 'https://y.supabase.co/', VITE_SUPABASE_PUBLISHABLE_KEY: 'pk' }), { base: 'https://y.supabase.co', key: 'pk' }) })
await t('plan statique valide et sans page privée', () => { const x = buildStaticSitemap(); wellFormed(x); assert.ok(!locs(x).some(isPrivate)) })

const run = async (env, fetchImpl, query) => withEnv(env, async () => { const real = globalThis.fetch; if (fetchImpl) globalThis.fetch = fetchImpl; try { const res = mkRes(); await handler({ query }, res); return res } finally { globalThis.fetch = real } })
await t('HTTP 200 + application/xml en mode normal', async () => {
  const r = await run(ENV, async () => ok(rows(3)))
  assert.equal(r.code, 200); assert.match(r.headers['content-type'], /^application\/xml/); assert.equal(r.headers['x-sitemap-mode'], 'full'); assert.match(r.headers['cache-control'], /s-maxage=3600/); wellFormed(r.body)
})
await t('variables Vercel absentes : 200 XML (jamais 503), sans cache', async () => {
  const r = await run({}, null)
  assert.equal(r.code, 200); assert.match(r.headers['content-type'], /^application\/xml/); assert.equal(r.headers['x-sitemap-mode'], 'static'); assert.equal(r.headers['cache-control'], 'no-store'); wellFormed(r.body)
})
await t('Supabase répond 500 : 200 XML dégradé', async () => { const r = await run(ENV, async () => ok({}, 500)); assert.equal(r.code, 200); assert.equal(r.headers['x-sitemap-mode'], 'static'); wellFormed(r.body) })
await t('Supabase répond 401 (mauvaise clé) : 200 XML dégradé', async () => { const r = await run(ENV, async () => ok({}, 401)); assert.equal(r.code, 200); wellFormed(r.body) })
await t('réseau coupé / délai dépassé : 200 XML dégradé', async () => { const r = await run(ENV, async () => { throw Object.assign(new Error('x'), { name: 'TimeoutError' }) }); assert.equal(r.code, 200); wellFormed(r.body) })
await t('diagnostic ?debug=1 : JSON sans aucune valeur secrète', async () => {
  const r = await run(ENV, async () => ok({}, 503), { debug: '1' })
  const j = JSON.parse(r.body); assert.equal(j.mode, 'static'); assert.equal(j.reason, 'supabase_http_503'); assert.equal(j.supabaseKeyConfigured, true)
  assert.ok(!r.body.includes('public-key') && !r.body.includes('x.supabase.co'))
})

import { readFileSync } from 'node:fs'
const robots = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8')
const rules = robots.split('\n').map((l) => l.replace(/#.*/, '').trim()).filter((l) => /^(allow|disallow):/i.test(l)).map((l) => { const [k, ...v] = l.split(':'); return { allow: /^allow/i.test(k), path: v.join(':').trim() } }).filter((r) => r.path)
const matches = (rule, path) => { const end = rule.path.endsWith('$'); const pat = end ? rule.path.slice(0, -1) : rule.path; return end ? path === pat : path.startsWith(pat) }
const allowed = (path) => { let best = null; for (const r of rules) if (matches(r, path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r; return !best || best.allow }
await t('robots.txt : pages publiques ouvertes, espaces privés bloqués', () => {
  for (const p of ['/', '/annonces', '/annonce/abc', '/proprietaires', '/comment-ca-marche', '/legal/conditions', '/sitemap.xml', '/google70150802f6baa8d4.html']) assert.ok(allowed(p), `bloqué à tort : ${p}`)
  for (const p of ['/proprietaire', '/proprietaire/annonces', '/proprietaire/annonces/nouvelle', '/locataire', '/locataire/favoris', '/admin', '/admin/annonces', '/paiement/retour', '/paiement/unlock/1', '/connexion', '/inscription', '/mot-de-passe-oublie', '/reinitialiser-mot-de-passe']) assert.ok(!allowed(p), `devrait être bloqué : ${p}`)
  assert.match(robots, /^Sitemap: https:\/\/jt-logement-rdc\.vercel\.app\/sitemap\.xml$/m)
})
console.log(`\n${n} tests OK`)

