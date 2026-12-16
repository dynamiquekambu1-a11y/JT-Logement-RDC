export const zar = (n: number | string) =>
  'R' + Number(n).toLocaleString('en-ZA', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).replace(/ /g, ',')
export const dateShort = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
export const dayMonth = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''
export const daysLeft = (d: string | null | undefined) =>
  d ? Math.max(0, Math.ceil((new Date(d).getTime() - Date.now()) / 86400000)) : 0
export const cleanFilter = (s: string) => s.replace(/[,()%*]/g, ' ').trim()
export const waLink = (num: string, text: string) =>
  `https://wa.me/${num.replace(/[^\d]/g, '')}?text=${encodeURIComponent(text)}`
export const timeAgo = (d: string | null | undefined) => {
  if (!d) return ''
  const sec = (Date.now() - new Date(d).getTime()) / 1000
  if (sec < 60) return 'Just now'
  if (sec < 3600) return `${Math.floor(sec / 60)}m`
  if (sec < 86400) return `${Math.floor(sec / 3600)}h`
  if (sec < 604800) return `${Math.floor(sec / 86400)}d`
  return new Date(d).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })
}
export const compact = (n: number) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace('.0', '') + 'K' : String(n))
