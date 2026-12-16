// PayFast ITN webhook. Verifies signature, confirms with PayFast, checks amount, then (idempotently)
// activates the purchase. Deploy with verify_jwt = false (PayFast calls it, not a signed-in user).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { createHash } from 'node:crypto'

const pfEncode = (v: string) =>
  encodeURIComponent(v.trim()).replace(/%20/g, '+').replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  try {
    const raw = await req.text()
    const pairs = [...new URLSearchParams(raw).entries()]
    const received = pairs.find(([k]) => k === 'signature')?.[1]
    const body = pairs.filter(([k]) => k !== 'signature')
    const live = Deno.env.get('PAYFAST_MODE') === 'live'
    const passphrase = Deno.env.get('PAYFAST_PASSPHRASE') || ''
    const merchantId = Deno.env.get('PAYFAST_MERCHANT_ID') || (live ? '' : '10000100')

    // 1. signature
    let s = body.map(([k, v]) => `${k}=${pfEncode(v)}`).join('&')
    if (passphrase) s += `&passphrase=${pfEncode(passphrase)}`
    if (createHash('md5').update(s).digest('hex') !== received) return new Response('Bad signature', { status: 400 })

    // 2. confirm with PayFast server
    const host = live ? 'https://www.payfast.co.za' : 'https://sandbox.payfast.co.za'
    const check = await fetch(`${host}/eng/query/validate`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.map(([k, v]) => `${k}=${pfEncode(v)}`).join('&'),
    })
    if ((await check.text()).trim() !== 'VALID') return new Response('Not validated', { status: 400 })

    const data = Object.fromEntries(body)
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

    // 3. match payment, merchant and amount
    const { data: payment } = await db.from('payments').select('*').eq('id', data.m_payment_id).maybeSingle()
    if (!payment) return new Response('Unknown payment', { status: 400 })
    if (data.merchant_id !== merchantId) return new Response('Wrong merchant', { status: 400 })
    if (Math.abs(Number(data.amount_gross) - Number(payment.amount)) > 0.01) return new Response('Amount mismatch', { status: 400 })

    if (data.payment_status !== 'COMPLETE') {
      if (['FAILED', 'CANCELLED'].includes(data.payment_status)) {
        await db.from('payments').update({ status: 'failed', provider_ref: data.pf_payment_id ?? null }).eq('id', payment.id).eq('status', 'pending')
      }
      return new Response('OK')
    }

    // 4. claim the payment atomically so a repeated ITN does nothing
    const { data: claimed } = await db.from('payments')
      .update({ status: 'paid', provider_ref: data.pf_payment_id ?? null, paid_at: new Date().toISOString() })
      .eq('id', payment.id).eq('status', 'pending').select().maybeSingle()
    if (!claimed) return new Response('OK')

    const { data: prop } = await db.from('properties').select('id,title,landlord_id').eq('id', payment.property_id).maybeSingle()
    if (payment.type === 'publication' && prop) {
      await db.from('properties').update({ status: 'pending', reject_reason: null }).eq('id', prop.id)
      await db.from('notifications').insert({ user_id: payment.user_id, title: 'Publication payment received', body: `${prop.title} is waiting for admin approval.`, link: '/landlord/listings' })
      const { data: admins } = await db.from('profiles').select('id').eq('role', 'admin')
      if (admins?.length) await db.from('notifications').insert(admins.map((a) => ({ user_id: a.id, title: 'New listing to review', body: prop.title, link: '/admin/properties' })))
    } else if (payment.type === 'unlock' && prop) {
      await db.from('property_unlocks').upsert(
        { student_id: payment.user_id, property_id: prop.id, payment_id: payment.id, status: 'unlocked' },
        { onConflict: 'student_id,property_id' })
      await db.from('notifications').insert([
        { user_id: payment.user_id, title: 'Payment of R50 successful', body: prop.title, link: '/student/unlocked' },
        { user_id: payment.user_id, title: 'Contact details unlocked', body: prop.title, link: `/property/${prop.id}` },
      ])
    }
    return new Response('OK')
  } catch (e) {
    console.error(e)
    return new Response('Error', { status: 500 })
  }
})
