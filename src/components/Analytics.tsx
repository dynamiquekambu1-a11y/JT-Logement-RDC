import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { gaEnabled, getConsent, loadGa, pageview, setConsent } from '../lib/analytics'

export default function Analytics() {
  const loc = useLocation()
  const [consent, setLocal] = useState(getConsent())
  useEffect(() => { if (consent === 'granted') loadGa() }, [consent])
  useEffect(() => { if (consent === 'granted') pageview(loc.pathname + loc.search) }, [loc.pathname, loc.search, consent])
  if (!gaEnabled || consent) return null
  const choose = (v: 'granted' | 'denied') => { setConsent(v); setLocal(v) }
  return (
    <div className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-xl rounded-xl border border-ink-line bg-white p-4 shadow-lg sm:inset-x-auto sm:right-4">
      <p className="text-sm text-slate-700">We use cookies for anonymous visit statistics (Google Analytics) to improve the site. See our <Link to="/legal/privacy" className="text-brand">Privacy Policy</Link>.</p>
      <div className="mt-3 flex gap-2">
        <button className="btn-primary !py-2" onClick={() => choose('granted')}>Accept</button>
        <button className="btn-outline !py-2" onClick={() => choose('denied')}>Decline</button>
      </div>
    </div>
  )
}
