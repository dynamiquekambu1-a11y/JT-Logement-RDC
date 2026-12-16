// Creates a pending payment and returns signed PayFast form fields.
// Secrets: PAYFAST_MODE (sandbox|live), PAYFAST_MERCHANT_ID, PAYFAST_MERCHANT_KEY, PAYFAST_PASSPHRASE, SITE_URL (optional, comma separated)
import { createClient } from 'npm:@supabase/supabase-js@2'
import { createHash } from 'node:crypto'

const PRICES: Record<string, number> = { publication: 150, unlock: 50 }
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const pfEncode = (v: string) =>
  encodeURIComponent(v.trim()).replace(/%20/g, '+').replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())

function signature(params: [string, string][], passphrase?: string) {
  let s = params.map(([k, v]) => `${k}=${pfEncode(v)}`).join('&')
  if (passphrase) s += `&passphrase=${pfEncode(passphrase)}`
  return createHash('md5').update(s).digest('hex')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const authHeader = req.headers.get('Authorization') ?? ''
    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } })
    const { data: { user } } = await userClient.auth.getUser()
    if (!user) return json({ error: 'Please sign in first.' }, 401)

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { type, property_id, site_url } = await req.json()
    if (!['publication', 'unlock'].includes(type) || !property_id) return json({ error: 'Invalid request.' }, 400)

    const { data: profile } = await admin.from('profiles').select('*').eq('id', user.id).single()
    if (!profile || profile.status === 'suspended') return json({ error: 'Your account cannot make payments.' }, 403)
    const { data: prop } = await admin.from('properties').select('*').eq('id', property_id).single()
    if (!prop) return json({ error: 'Property not found.' }, 404)

    if (type === 'publication') {
      if (profile.role !== 'landlord' || prop.landlord_id !== user.id) return json({ error: 'Not your listing.' }, 403)
      if (!['draft', 'rejected', 'expired'].includes(prop.status)) return json({ error: 'This listing cannot be paid for right now.' }, 400)
      const { data: priv } = await admin.from('property_private').select('*').eq('property_id', prop.id).maybeSingle()
      const { count } = await admin.from('property_images').select('id', { count: 'exact', head: true }).eq('property_id', prop.id)
      if (!priv?.exact_address || !priv?.phone || !priv?.whatsapp) return json({ error: 'Please complete the private contact details first.' }, 400)
      if (!count) return json({ error: 'Please add at least one photo first.' }, 400)
    } else {
      if (profile.role !== 'student') return json({ error: 'Only student accounts can unlock contact details.' }, 403)
      if (prop.is_demo) return json({ error: 'This is a demo listing. Contact details cannot be purchased.' }, 400)
      if (prop.status !== 'active' || new Date(prop.expires_at) <= new Date()) return json({ error: 'This listing is no longer available.' }, 400)
      const { data: existing } = await admin.from('property_unlocks').select('id').eq('student_id', user.id).eq('property_id', prop.id).eq('status', 'unlocked').maybeSingle()
      if (existing) return json({ error: 'You already unlocked this property.' }, 400)
    }

    const amount = PRICES[type]
    const { data: payment, error } = await admin.from('payments')
      .insert({ user_id: user.id, type, property_id: prop.id, amount, status: 'pending' }).select().single()
    if (error) throw error

    const live = Deno.env.get('PAYFAST_MODE') === 'live'
    const merchantId = Deno.env.get('PAYFAST_MERCHANT_ID') || (live ? '' : '10000100')
    const merchantKey = Deno.env.get('PAYFAST_MERCHANT_KEY') || (live ? '' : '46f0cd694581a')
    const passphrase = Deno.env.get('PAYFAST_PASSPHRASE') || (live ? '' : '')
    if (!merchantId || !merchantKey) return json({ error: 'Payments are not configured yet.' }, 500)

    const allowed = (Deno.env.get('SITE_URL') ?? '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean)
    const site = String(site_url ?? '').replace(/\/$/, '')
    const base = allowed.length ? (allowed.includes(site) ? site : allowed[0]) : site
    if (!/^https?:\/\//.test(base)) return json({ error: 'Invalid site URL.' }, 400)

    const [first, ...rest] = (profile.full_name || 'Customer').split(' ')
    const params: [string, string][] = [
      ['merchant_id', merchantId],
      ['merchant_key', merchantKey],
      ['return_url', `${base}/payment/return?pid=${payment.id}`],
      ['cancel_url', `${base}/payment/return?pid=${payment.id}&cancelled=1`],
      ['notify_url', `${url}/functions/v1/payfast-itn`],
      ['name_first', first],
      ['name_last', rest.join(' ') || '-'],
      ['email_address', user.email ?? ''],
      ['m_payment_id', payment.id],
      ['amount', amount.toFixed(2)],
      ['item_name', type === 'publication' ? 'Listing publication (30 days)' : 'Unlock landlord details'],
      ['custom_str1', type],
    ]
    const fields = Object.fromEntries([...params, ['signature', signature(params, passphrase)]])
    const action = live ? 'https://www.payfast.co.za/eng/process' : 'https://sandbox.payfast.co.za/eng/process'
    return json({ payment_id: payment.id, action, fields })
  } catch (e) {
    console.error(e)
    return json({ error: 'Could not start the payment. Please try again.' }, 500)
  }
})
