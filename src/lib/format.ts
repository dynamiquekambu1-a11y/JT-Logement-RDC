export const usd = (n: number | string) =>
  '$' + Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

export const dateShort = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
export const dayMonth = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : ''
export const daysLeft = (d: string | null | undefined) =>
  d ? Math.max(0, Math.ceil((new Date(d).getTime() - Date.now()) / 86400000)) : 0
export const cleanFilter = (s: string) => s.replace(/[,()%*]/g, ' ').trim()
export const waLink = (num: string, text: string) =>
  `https://wa.me/${num.replace(/[^\d]/g, '')}?text=${encodeURIComponent(text)}`
export const timeAgo = (d: string | null | undefined) => {
  if (!d) return ''
  const sec = (Date.now() - new Date(d).getTime()) / 1000
  if (sec < 60) return 'À l\'instant'
  if (sec < 3600) return `il y a ${Math.floor(sec / 60)} min`
  if (sec < 86400) return `il y a ${Math.floor(sec / 3600)} h`
  if (sec < 604800) return `il y a ${Math.floor(sec / 86400)} j`
  return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
}
export const compact = (n: number) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace('.0', '').replace('.', ',') + 'K' : String(n))
