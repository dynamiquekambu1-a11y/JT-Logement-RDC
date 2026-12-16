import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Gift, ImagePlus, Lock, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { LANDMARKS, PRICES, PROPERTY_TYPES, QUARTIERS } from '../../lib/config'
import { COMMUNE_GROUPS } from '../../lib/provinces'
import { PROPERTY_SELECT, sortImages } from '../../lib/api'
import { frError } from '../../lib/errors'
import type { Property, PropertyImage } from '../../lib/types'
import { ErrorBox, Field, PageSpinner, Spinner } from '../../components/ui'
import Collage from '../../components/Collage'
import { compressImage } from '../../lib/image'

const MAX_IMAGES = 4
type Img = PropertyImage & { file?: File; preview?: string }

export default function ListingForm() {
  const { id } = useParams()
  const { profile, isOwner } = useAuth()
  const nav = useNavigate()
  const editing = !!id
  const [loading, setLoading] = useState(editing)
  const [status, setStatus] = useState<string | null>(null)
  const [ownerId, setOwnerId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [images, setImages] = useState<Img[]>([])
  const [removed, setRemoved] = useState<Img[]>([])
  const [f, setF] = useState({
    title: '', property_type: 'Chambre simple', monthly_rent: '', commune: '', quartier: '', landmark: '', bedrooms: '1', bathrooms: '1',
    furnished: false, available_from: '', description: '', exact_address: '', phone: profile?.phone ?? '', whatsapp: profile?.whatsapp ?? '',
  })
  const [quota, setQuota] = useState<{ used: number; free: number; remaining: number; unlimited?: boolean } | null>(null)
  useEffect(() => {
    supabase.rpc('landlord_quota').then(({ data }) => {
      const q: any = Array.isArray(data) ? data[0] : data
      if (!q) return
      if (q.unlimited) { setQuota({ used: 0, free: 0, remaining: 0, unlimited: true }); return }
      const lim = Number(q.limit ?? PRICES.freeListings), used = Number(q.used ?? 0)
      setQuota({ used, free: lim, remaining: Math.max(0, lim - used) })
    })
  }, [])
  const set = (k: keyof typeof f, v: string | boolean) => setF((s) => ({ ...s, [k]: v }))

  useEffect(() => {
    if (!id) return
    ;(async () => {
      const { data } = await supabase.from('properties').select(PROPERTY_SELECT).eq('id', id).maybeSingle()
      const { data: priv } = await supabase.from('property_private').select('*').eq('property_id', id).maybeSingle()
      if (data) {
        const p = sortImages(data as Property)
        setStatus(p.status)
        setOwnerId(p.landlord_id)
        setF({ title: p.title, property_type: p.property_type, monthly_rent: String(p.monthly_rent), commune: p.commune, quartier: p.quartier ?? '', landmark: p.landmark ?? '', bedrooms: String(p.bedrooms), bathrooms: String(p.bathrooms), furnished: p.furnished, available_from: p.available_from ?? '', description: p.description, exact_address: priv?.exact_address ?? '', phone: priv?.phone ?? '', whatsapp: priv?.whatsapp ?? '' })
        setImages((p.property_images ?? []) as Img[])
      }
      setLoading(false)
    })()
  }, [id])

  const addFiles = (files: FileList | null) => {
    if (!files) return
    const next: Img[] = []
    for (const file of Array.from(files)) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setErr('Seules les photos JPG, PNG ou WebP sont autorisées.'); continue }
      if (file.size > 25 * 1024 * 1024) { setErr(`${file.name} est trop volumineux.`); continue }
      next.push({ url: '', position: 0, file, preview: URL.createObjectURL(file) })
    }
    setImages((cur) => { if (cur.length + next.length > MAX_IMAGES) setErr('Une annonce contient au maximum 4 photos — elles sont affichées en collage.'); return [...cur, ...next].slice(0, MAX_IMAGES) })
  }
  const removeImg = (i: number) => { const im = images[i]; if (im.storage_path || im.id) setRemoved((r) => [...r, im]); setImages(images.filter((_, j) => j !== i)) }

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null)
    if (!profile) return
    if (!images.length) return setErr('Veuillez ajouter au moins une photo.')
    if (!f.commune) return setErr('Veuillez choisir une commune de Kinshasa.')
    setBusy(true)
    try {
      const row = {
        title: f.title.trim(), property_type: f.property_type, monthly_rent: Number(f.monthly_rent), province: 'Kinshasa',
        commune: f.commune, quartier: f.quartier.trim(), landmark: f.landmark || null,
        bedrooms: Number(f.bedrooms), bathrooms: Number(f.bathrooms), furnished: f.furnished,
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
      // Une annonce déjà soumise (en attente, en ligne, suspendue) reste dans son état après modification :
      // on revient à la liste au lieu de renvoyer vers le paiement.
      const alreadyPublished = editing && !!status && !['draft', 'rejected', 'expired'].includes(status)
      const mine = !editing || ownerId === profile.id
      if (alreadyPublished) {
        nav(mine ? '/proprietaire/annonces' : '/admin/annonces', { replace: true })
        return
      }
      if (isOwner) {
        // Le compte propriétaire principal publie immédiatement, gratuitement et
        // sans limite : jamais de redirection vers le paiement. Pour l'annonce
        // d'un autre propriétaire, on revient à l'administration (il ne faut pas
        // consommer le quota de ce propriétaire à sa place).
        if (mine) {
          const { error: se } = await supabase.rpc('submit_free_listing', { pid })
          if (se) throw se
          nav('/proprietaire/annonces', { replace: true, state: { submitted: true } })
          return
        }
        nav('/admin/annonces', { replace: true })
        return
      }
      nav(`/paiement/publication/${pid}`, { replace: true })
    } catch (e: any) { setErr(frError(e)); setBusy(false) }
  }

  if (loading) return <PageSpinner />
  const quartierSuggestions = f.commune ? (QUARTIERS[f.commune] ?? []) : []
  const alreadyPublished = editing && !!status && !['draft', 'rejected', 'expired'].includes(status)
  const mine = !editing || ownerId === profile?.id
  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl space-y-6">
      <ErrorBox message={err} />
      {!editing && isOwner && (
        <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
          <Gift size={20} className="shrink-0" />
          <span><b>Compte propriétaire principal : publications gratuites illimitées.</b> Votre annonce sera mise en ligne immédiatement, sans paiement.</span>
        </div>
      )}
      {!editing && !isOwner && quota && !quota.unlimited && (
        <div className={`flex items-center gap-3 rounded-xl p-4 text-sm ${quota.remaining > 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
          <Gift size={20} className="shrink-0" />
          {quota.remaining > 0 ? <span><b>{quota.remaining} publication{quota.remaining === 1 ? '' : 's'} gratuite{quota.remaining === 1 ? '' : 's'} restante{quota.remaining === 1 ? '' : 's'} sur {quota.free} (offre unique par compte, valable à vie).</b> Celle-ci ne coûtera rien.</span> : <span><b>Vous avez utilisé vos {quota.free} publications gratuites.</b> Cette annonce coûte ${PRICES.publication} (les gratuités sont valables une seule fois par compte et ne se renouvellent jamais).</span>}
        </div>
      )}
      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">Détails du logement <span className="text-xs font-normal text-ink-soft">(public)</span></h2>
        <Field label="Titre de l'annonce"><input required className="input" placeholder="ex. Appartement meublé 2 chambres à Gombe" value={f.title} onChange={(e) => set('title', e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type de bien"><select className="input" value={f.property_type} onChange={(e) => set('property_type', e.target.value)}>{PROPERTY_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Loyer mensuel ($)"><input required type="number" min={1} step="1" className="input" placeholder="ex. 150" value={f.monthly_rent} onChange={(e) => set('monthly_rent', e.target.value)} /></Field>
          <Field label="Province"><input className="input bg-ink-bg" value="Kinshasa" readOnly disabled /></Field>
          <Field label="Commune (Kinshasa)">
            <select required className="input" value={f.commune} onChange={(e) => set('commune', e.target.value)}>
              <option value="">Choisir une commune…</option>
              {COMMUNE_GROUPS.map(([d, list]) => (
                <optgroup key={d} label={`District de ${d}`}>{list.map((c) => <option key={c}>{c}</option>)}</optgroup>
              ))}
            </select>
          </Field>
          <Field label="Quartier">
            <input required className="input" list="quartiers" placeholder={f.commune ? `ex. ${quartierSuggestions[0] ?? 'Quartier'}` : 'Choisissez d\'abord une commune'} value={f.quartier} onChange={(e) => set('quartier', e.target.value)} />
            <datalist id="quartiers">{quartierSuggestions.map((q) => <option key={q} value={q} />)}</datalist>
          </Field>
          <Field label="Point de repère à proximité (facultatif)">
            <select className="input" value={f.landmark} onChange={(e) => set('landmark', e.target.value)}><option value="">—</option>{LANDMARKS.map((u) => <option key={u}>{u}</option>)}</select>
          </Field>
          <Field label="Disponible à partir du"><input type="date" className="input" value={f.available_from} onChange={(e) => set('available_from', e.target.value)} /></Field>
          <Field label="Chambres"><input type="number" min={0} className="input" value={f.bedrooms} onChange={(e) => set('bedrooms', e.target.value)} /></Field>
          <Field label="Salles de bain"><input type="number" min={0} className="input" value={f.bathrooms} onChange={(e) => set('bathrooms', e.target.value)} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.furnished} onChange={(e) => set('furnished', e.target.checked)} />Meublé</label>
        <Field label="Description"><textarea required className="input min-h-28" placeholder="Règles, équipements, eau et électricité, distance aux marchés et arrêts de bus…" value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="flex items-center gap-2 font-semibold"><Lock size={16} className="text-brand" />Coordonnées privées <span className="text-xs font-normal text-ink-soft">(affichées uniquement après le paiement de ${PRICES.unlock} par un locataire)</span></h2>
        <Field label="Adresse exacte"><input required className="input" placeholder="ex. 12, avenue de la Libération, quartier Golf" value={f.exact_address} onChange={(e) => set('exact_address', e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Numéro de téléphone"><input required type="tel" className="input" placeholder="+243 …" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="Numéro WhatsApp"><input required type="tel" className="input" placeholder="+243 …" value={f.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} /></Field>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold">Photos <span className="text-xs font-normal text-ink-soft">({images.length}/{MAX_IMAGES} · jusqu'à 4 photos en collage · optimisées automatiquement)</span></h2>
        <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
          {images.map((im, i) => (
            <div key={i} className="group relative aspect-square overflow-hidden rounded-lg border border-ink-line">
              <img src={im.preview ?? im.url} alt="" className="h-full w-full object-cover" />
              {i === 0 && <span className="absolute left-1 top-1 rounded bg-brand px-1.5 py-0.5 text-[10px] font-semibold text-white">Couverture</span>}
              <button type="button" onClick={() => removeImg(i)} className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-red-600 shadow" aria-label="Retirer"><Trash2 size={13} /></button>
            </div>))}
          {images.length < MAX_IMAGES && (
            <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-ink-line text-ink-soft hover:border-brand hover:text-brand"><ImagePlus size={22} /><span className="text-xs">Ajouter des photos</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} /></label>)}
        </div>
        {images.length > 1 && <div className="mt-4"><p className="mb-1.5 text-xs font-medium text-ink-soft">Aperçu de votre annonce</p><div className="overflow-hidden rounded-xl border border-ink-line"><Collage title="Aperçu" images={images.map((im, i) => ({ id: String(i), property_id: '', url: im.preview ?? im.url, position: i })) as any} /></div></div>}
      </section>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" className="btn-outline" onClick={() => nav('/proprietaire/annonces')}>Annuler</button>
        <button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : alreadyPublished || (isOwner && !mine) ? 'Enregistrer les modifications' : isOwner ? (editing ? 'Enregistrer & republier gratuitement' : 'Enregistrer & publier gratuitement') : 'Enregistrer & prévisualiser'}</button>
      </div>
    </form>
  )
}
