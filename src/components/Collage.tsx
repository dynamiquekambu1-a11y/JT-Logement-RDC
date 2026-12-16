import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import type { PropertyImage } from '../lib/types'
import { PropertyImage as Img } from './PropertyCard'

// Jusqu'à 4 photos présentées comme UNE seule image (style publication de réseau social) : 1 / 2 côte à côte / 1+2 / grille 2x2.
export default function Collage({ images, title, onOpen, className = '' }: { images: PropertyImage[]; title: string; onOpen?: (i: number) => void; className?: string }) {
  const list = images.slice(0, 4)
  const n = list.length
  const wrap = n === 1 ? 'aspect-[16/10]' : n === 2 ? 'aspect-[16/10] grid grid-cols-2 gap-0.5' : 'aspect-[4/3] grid grid-cols-2 grid-rows-2 gap-0.5'
  if (!n) return <Img alt={title} className={`aspect-[16/10] w-full ${className}`} />
  return (
    <div className={`overflow-hidden bg-slate-100 ${wrap} ${className}`}>
      {list.map((im, i) => (
        <button type="button" key={i} onClick={() => onOpen?.(i)} aria-label={`Ouvrir la photo ${i + 1}`}
          className={`group relative block h-full w-full overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${n === 3 && i === 0 ? 'row-span-2' : ''}`}>
          <Img src={im.url} alt={`${title} - photo ${i + 1}`} className="h-full w-full transition duration-300 group-hover:scale-[1.03]" />
        </button>
      ))}
    </div>
  )
}

export function Lightbox({ images, index, onClose, title }: { images: PropertyImage[]; index: number; onClose: () => void; title?: string }) {
  const [i, setI] = useState(index)
  const n = images.length
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') setI((x) => (x + 1) % n)
      if (e.key === 'ArrowLeft') setI((x) => (x - 1 + n) % n)
    }
    window.addEventListener('keydown', h)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = '' }
  }, [n, onClose])
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90" onClick={onClose}>
      <button className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25" onClick={onClose} aria-label="Fermer"><X size={22} /></button>
      {n > 1 && <button className="absolute left-3 rounded-full bg-white/15 p-2 text-white hover:bg-white/25" onClick={(e) => { e.stopPropagation(); setI((i - 1 + n) % n) }} aria-label="Photo précédente"><ChevronLeft size={26} /></button>}
      <img src={images[i].url} alt={title ? `${title} - photo ${i + 1}` : `Photo ${i + 1}`} className="max-h-[92vh] max-w-[96vw] object-contain" onClick={(e) => e.stopPropagation()} />
      {n > 1 && <button className="absolute right-3 rounded-full bg-white/15 p-2 text-white hover:bg-white/25" onClick={(e) => { e.stopPropagation(); setI((i + 1) % n) }} aria-label="Photo suivante"><ChevronRight size={26} /></button>}
      <span className="absolute bottom-4 rounded-full bg-black/50 px-3 py-1 text-xs text-white">{i + 1} / {n}</span>
    </div>
  )
}
