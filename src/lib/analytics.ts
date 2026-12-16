// Google Analytics 4 optionnel (VITE_GA_MEASUREMENT_ID), chargé uniquement après le consentement du visiteur.
// Le consentement est stocké sous la clé jt_rdc_cookie_consent (Loi RDC n° 18/017 sur les données personnelles).
declare global { interface Window { dataLayer: unknown[]; gtag: (...args: unknown[]) => void } }

const ID = import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined
const KEY = 'jt_rdc_cookie_consent'
const directGa = Boolean(ID && /^G-[A-Z0-9]+$/i.test(ID))
export const gaEnabled = directGa
let loaded = false

export function getConsent(): 'granted' | 'denied' | null {
  try { return (localStorage.getItem(KEY) as 'granted' | 'denied' | null) } catch { return null }
}
export function setConsent(v: 'granted' | 'denied') {
  try { localStorage.setItem(KEY, v) } catch { /* navigation privée */ }
  if (v === 'granted') loadGa()
}
export function loadGa() {
  if (!directGa || loaded) return
  loaded = true
  window.dataLayer = window.dataLayer || []
  window.gtag = function () { window.dataLayer.push(arguments) }
  window.gtag('js', new Date())
  window.gtag('config', ID, { send_page_view: false, anonymize_ip: true })
  const s = document.createElement('script')
  s.async = true
  s.src = `https://www.googletagmanager.com/gtag/js?id=${ID}`
  document.head.appendChild(s)
}
export function pageview(path: string) {
  if (getConsent() !== 'granted') return
  window.dataLayer = window.dataLayer || []
  window.dataLayer.push({ event: 'virtual_page_view', page_path: path, page_title: document.title })
  if (loaded) window.gtag('event', 'page_view', { page_path: path, page_title: document.title })
}
export function trackEvent(name: string, params?: Record<string, unknown>) {
  if (getConsent() !== 'granted') return
  window.dataLayer = window.dataLayer || []
  window.dataLayer.push({ event: name, ...params })
  if (loaded) window.gtag('event', name, params)
}
