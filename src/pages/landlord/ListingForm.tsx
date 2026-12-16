import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ImagePlus, Lock, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { CITIES, PROPERTY_TYPES, UNIVERSITIES } from '../../lib/config'
import { PROPERTY_SELECT, sortImages } from '../../lib/api'
import type { Property, PropertyImage } from '../../lib/types'
import { ErrorBox, Field, PageSpinner, Spinner } from '../../components/ui'
import Collage from '../../components/Collage'
import { compressImage } from '../../lib/image'
import { Gift } from 'lucide-react'

const MAX_IMAGES = 4
type Img = PropertyImage & { file?: File; preview?: string }

export default function ListingForm() {
  const { id } = useParams()
  const { profile } = useAuth()
  const nav = useNavigate()
  const editing = !!id
  const [loading, setLoading] = useState(editing)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [images, setImages] = useState<Img[]>([])
  const [removed, setRemoved] = useState<Img[]>([])
  const [f, setF] = useState({
    title: '', property_type: 'Single room', monthly_rent: '', city: '', suburb: '', university: '', bedrooms: '1', bathrooms: '1',
    furnished: false, available_from: '', description: '', exact_address: '', phone: profile?.phone ?? '', whatsapp: profile?.whatsapp ?? '',
  })
  const [quota, setQuota] = useState<{ used: number; free: number; remaining: number } | null>(null)
  useEffect(() => { supabase.rpc('landlord_quota').then(({ data }) => { const q: any = Array.isArray(data) ? data[0] : data; if (q) { const lim = Number(q.limit ?? 2), used = Number(q.used ?? 0); setQuota({ used, free: lim, remaining: Math.max(0, lim - used) }) } }) }, [])
  const set = (k: keyof typeof f, v: string | boolean) => setF((s) => ({ ...s, [k]: v }))

  useEffect(() => {
    if (!id) return
    ;(async () => {
      const { data } = await supabase.from('properties').select(PROPERTY_SELECT).eq('id', id).maybeSingle()
      const { data: priv } = await supabase.from('property_private').select('*').eq('property_id', id).maybeSingle()
      if (data) {
        const p = sortImages(data as Property)
        setF({ title: p.title, property_type: p.property_type, monthly_rent: String(p.monthly_rent), city: p.city, suburb: p.suburb, university: p.university ?? '', bedrooms: String(p.bedrooms), bathrooms: String(p.bathrooms), furnished: p.furnished, available_from: p.available_from ?? '', description: p.description, exact_address: priv?.exact_address ?? '', phone: priv?.phone ?? '', whatsapp: priv?.whatsapp ?? '' })
        setImages((p.property_images ?? []) as Img[])
      }
      setLoading(false)
    })()
  }, [id])

  const addFiles = (files: FileList | null) => {
    if (!files) return
    const next: Img[] = []
    for (const file of Array.from(files)) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setErr('Only JPG, PNG or WebP photos are allowed.'); continue }
      if (file.size > 25 * 1024 * 1024) { setErr(`${file.name} is too large.`); continue }
      next.push({ url: '', position: 0, file, preview: URL.createObjectURL(file) })
    }
    setImages((cur) => { if (cur.length + next.length > MAX_IMAGES) setErr('A post holds up to 4 photos — they are shown as one collage.'); return [...cur, ...next].slice(0, MAX_IMAGES) })
  }
  const removeImg = (i: number) => { const im = images[i]; if (im.storage_path || im.id) setRemoved((r) => [...r, im]); setImages(images.filter((_, j) => j !== i)) }

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null)
    if (!profile) return
    if (!images.length) return setErr('Please add at least one photo.')
    setBusy(true)
    try {
      const row = {
        title: f.title.trim(), property_type: f.property_type, monthly_rent: Number(f.monthly_rent), city: f.city.trim(), suburb: f.suburb.trim(),
        university: f.university || null, bedrooms: Number(f.bedrooms), bathrooms: Number(f.bathrooms), furnished: f.furnished,
        available_from: f.available_from || null, description: f.description.trim(),
      }
      let pid = id
      if (editing) {
        const { error } = await supabase.from('properties').update(row).eq('id', id); if (error) throw error
      } else {
        const { data, error } = await supabase.from('properties').insert({ ...row, landlord_id: profile.id }).select('id').single(); if (error) throw error
        pid = data.id
      }
      const { error: pe } = await supabase.from('property_private').upsert({ property_id: pid, exact_address: f.exact_address.trim(), phone: f.phone.trim(), whatsapp: f.whatsapp.trim() }); if (pe) throw pe

      for (const im of removed) {
        if (im.storage_path) await supabase.storage.from('property-images').remove([im.storage_path])
        if (im.id) await supabase.from('property_images').delete().eq('id', im.id)
      }
      for (let i = 0; i < images.length; i++) {
        const im = images[i]
        if (im.file) {
          const blob = await compressImage(im.file, 1600, 0.88)
          const path = `${profile.id}/${pid}/${crypto.randomUUID()}.jpg`
          const { error: ue } = await supabase.storage.from('property-images').upload(path, blob, { contentType: 'image/jpeg' }); if (ue) throw ue
          const url = supabase.storage.from('property-images').getPublicUrl(path).data.publicUrl
          const { error: ie } = await supabase.from('property_images').insert({ property_id: pid, url, storage_path: path, position: i }); if (ie) throw ie
        } else if (im.id) await supabase.from('property_images').update({ position: i }).eq('id', im.id)
      }
      nav(`/checkout/publication/${pid}`, { replace: true })
    } catch (e: any) { setErr(e.message ?? 'Something went wrong.'); setBusy(false) }
  }

  if (loading) return <PageSpinner />
  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl space-y-6">
      <ErrorBox message={err} />
      {!editing && quota && (
        <div className={`flex items-center gap-3 rounded-xl p-4 text-sm ${quota.remaining > 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
          <Gift size={20} className="shrink-0" />
          {quota.remaining > 0 ? <span><b>{quota.remaining} of {quota.free} free posts left this month.</b> This one will cost nothing.</span> : <span><b>You used your {quota.free} free posts this month.</b> This post costs R150 (free posts reset on the 1st).</span>}
        </div>
      )}
      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">Property details <span className="text-xs font-normal text-ink-soft">(public)</span></h2>
        <Field label="Property title"><input required className="input" placeholder="e.g. Furnished room near campus" value={f.title} onChange={(e) => set('title', e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Property type"><select className="input" value={f.property_type} onChange={(e) => set('property_type', e.target.value)}>{PROPERTY_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Monthly rent (R)"><input required type="number" min={1} step="1" className="input" value={f.monthly_rent} onChange={(e) => set('monthly_rent', e.target.value)} /></Field>
          <Field label="City"><input required list="cities" className="input" value={f.city} onChange={(e) => set('city', e.target.value)} /><datalist id="cities">{CITIES.map((c) => <option key={c} value={c} />)}</datalist></Field>
          <Field label="Suburb"><input required className="input" value={f.suburb} onChange={(e) => set('suburb', e.target.value)} /></Field>
          <Field label="Nearest university (optional)"><select className="input" value={f.university} onChange={(e) => set('university', e.target.value)}><option value="">—</option>{UNIVERSITIES.map((u) => <option key={u}>{u}</option>)}</select></Field>
          <Field label="Available from"><input type="date" className="input" value={f.available_from} onChange={(e) => set('available_from', e.target.value)} /></Field>
          <Field label="Bedrooms"><input type="number" min={0} className="input" value={f.bedrooms} onChange={(e) => set('bedrooms', e.target.value)} /></Field>
          <Field label="Bathrooms"><input type="number" min={0} className="input" value={f.bathrooms} onChange={(e) => set('bathrooms', e.target.value)} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.furnished} onChange={(e) => set('furnished', e.target.checked)} />Furnished</label>
        <Field label="Description"><textarea required className="input min-h-28" placeholder="Rules, what is included, distance to campus…" value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="flex items-center gap-2 font-semibold"><Lock size={16} className="text-brand" />Private contact details <span className="text-xs font-normal text-ink-soft">(shown only after a student pays R50)</span></h2>
        <Field label="Exact address"><input required className="input" value={f.exact_address} onChange={(e) => set('exact_address', e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone number"><input required type="tel" className="input" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="WhatsApp number"><input required type="tel" className="input" value={f.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} /></Field>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold">Photos <span className="text-xs font-normal text-ink-soft">({images.length}/{MAX_IMAGES} · up to 4 photos make one collage · optimised automatically)</span></h2>
        <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
          {images.map((im, i) => (
            <div key={i} className="group relative aspect-square overflow-hidden rounded-lg border border-ink-line">
              <img src={im.preview ?? im.url} alt="" className="h-full w-full object-cover" />
              {i === 0 && <span className="absolute left-1 top-1 rounded bg-brand px-1.5 py-0.5 text-[10px] font-semibold text-white">Cover</span>}
              <button type="button" onClick={() => removeImg(i)} className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-red-600 shadow" aria-label="Remove"><Trash2 size={13} /></button>
            </div>))}
          {images.length < MAX_IMAGES && (
            <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-ink-line text-ink-soft hover:border-brand hover:text-brand"><ImagePlus size={22} /><span className="text-xs">Add photos</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} /></label>)}
        </div>
        {images.length > 1 && <div className="mt-4"><p className="mb-1.5 text-xs font-medium text-ink-soft">Preview of your post</p><div className="overflow-hidden rounded-xl border border-ink-line"><Collage title="Preview" images={images.map((im, i) => ({ id: String(i), property_id: '', url: im.preview ?? im.url, position: i })) as any} /></div></div>}
      </section>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" className="btn-outline" onClick={() => nav('/landlord/listings')}>Cancel</button>
        <button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Save & preview'}</button>
      </div>
    </form>
  )
}
