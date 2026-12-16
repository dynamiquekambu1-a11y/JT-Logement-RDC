import { supabase } from './supabase'
import { cleanFilter } from './format'
import type { Property } from './types'

export interface Filters {
  location?: string; university?: string; type?: string
  minPrice?: string; maxPrice?: string; beds?: string
  furnished?: '' | 'yes' | 'no'; availableNow?: boolean
}

export const PROPERTY_SELECT = '*, property_images(url, position)'

export function sortImages(p: Property): Property {
  return { ...p, property_images: [...(p.property_images ?? [])].sort((a, b) => a.position - b.position) }
}

export async function searchProperties(f: Filters, opts: { limit?: number; offset?: number; order?: 'recent' | 'popular' } = {}) {
  let q = supabase.from('properties').select(PROPERTY_SELECT, { count: 'exact' }).eq('status', 'active').gt('expires_at', new Date().toISOString())
  const loc = cleanFilter(f.location ?? '')
  if (loc) q = q.or(`city.ilike.%${loc}%,suburb.ilike.%${loc}%`)
  const uni = cleanFilter(f.university ?? '')
  if (uni) q = q.ilike('university', `%${uni}%`)
  if (f.type) q = q.eq('property_type', f.type)
  if (f.minPrice) q = q.gte('monthly_rent', Number(f.minPrice))
  if (f.maxPrice) q = q.lte('monthly_rent', Number(f.maxPrice))
  if (f.beds) q = q.gte('bedrooms', Number(f.beds))
  if (f.furnished === 'yes') q = q.eq('furnished', true)
  if (f.furnished === 'no') q = q.eq('furnished', false)
  if (f.availableNow) q = q.or(`available_from.is.null,available_from.lte.${new Date().toISOString().slice(0, 10)}`)
  q = opts.order === 'popular' ? q.order('likes', { ascending: false }).order('views', { ascending: false }) : q.order('published_at', { ascending: false })
  if (opts.limit) q = opts.offset ? q.range(opts.offset, opts.offset + opts.limit - 1) : q.limit(opts.limit)
  const { data, error, count } = await q
  if (error) throw error
  return { items: ((data ?? []) as Property[]).map(sortImages), count: count ?? 0 }
}

export async function getProperty(id: string) {
  const { data, error } = await supabase.from('properties').select(PROPERTY_SELECT).eq('id', id).maybeSingle()
  if (error) throw error
  return data ? sortImages(data as Property) : null
}

export async function startCheckout(type: 'publication' | 'unlock', propertyId: string) {
  const { data, error } = await supabase.functions.invoke('create-payment', {
    body: { type, property_id: propertyId, site_url: window.location.origin },
  })
  if (error) {
    let msg = error.message
    try { const j = await (error as any).context?.json?.(); if (j?.error) msg = j.error } catch { /* ignore */ }
    throw new Error(msg)
  }
  return data as { payment_id: string; action: string; fields: Record<string, string> }
}

export function submitToPayFast(action: string, fields: Record<string, string>) {
  const form = document.createElement('form')
  form.method = 'POST'
  form.action = action
  Object.entries(fields).forEach(([k, v]) => {
    const i = document.createElement('input')
    i.type = 'hidden'; i.name = k; i.value = v
    form.appendChild(i)
  })
  document.body.appendChild(form)
  form.submit()
}

export function filtersToParams(f: Filters) {
  const p = new URLSearchParams()
  Object.entries(f).forEach(([k, v]) => { if (v) p.set(k, String(v)) })
  return p
}
export function paramsToFilters(p: URLSearchParams): Filters {
  return {
    location: p.get('location') ?? '', university: p.get('university') ?? '', type: p.get('type') ?? '',
    minPrice: p.get('minPrice') ?? '', maxPrice: p.get('maxPrice') ?? '', beds: p.get('beds') ?? '',
    furnished: (p.get('furnished') as Filters['furnished']) ?? '', availableNow: p.get('availableNow') === 'true',
  }
}

const once = (key: string) => { try { if (sessionStorage.getItem(key)) return false; sessionStorage.setItem(key, '1') } catch { /* ignore */ } return true }
export function viewOnce(id: string) { if (!once('jt_v_' + id)) return false; supabase.rpc('increment_views', { pid: id }).then(() => {}); return true }
export function shareOnce(id: string) { if (!once('jt_s_' + id)) return false; supabase.rpc('increment_shares', { pid: id }).then(() => {}); return true }
