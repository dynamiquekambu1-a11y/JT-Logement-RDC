import type { Payment } from '../../lib/types'
import { dateShort, usd } from '../../lib/format'
import { PageSpinner, StatusPill } from '../../components/ui'

const TYPE_FR: Record<string, string> = { publication: 'Publication', unlock: 'Déblocage' }

export function PaymentsTable({ rows, loading, showUser, actions }: { rows: Payment[]; loading?: boolean; showUser?: boolean; actions?: (p: Payment) => React.ReactNode }) {
  if (loading) return <PageSpinner />
  if (!rows.length) return <p className="py-10 text-center text-sm text-ink-soft">Aucun paiement pour le moment.</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead><tr className="text-xs text-ink-soft"><th className="py-2 pr-3 font-medium">Annonce</th>{showUser && <th className="py-2 pr-3 font-medium">Utilisateur</th>}<th className="py-2 pr-3 font-medium">Type</th><th className="py-2 pr-3 font-medium">Date</th><th className="py-2 pr-3 font-medium">Montant</th><th className="py-2 pr-3 font-medium">Statut</th>{actions && <th />}</tr></thead>
        <tbody>{rows.map((p) => (
          <tr key={p.id} className="border-t border-ink-line">
            <td className="max-w-[200px] truncate py-3 pr-3 font-medium">{p.properties?.title ?? '—'}</td>
            {showUser && <td className="py-3 pr-3 text-ink-soft">{p.profiles?.full_name ?? '—'}</td>}
            <td className="py-3 pr-3">{TYPE_FR[p.type] ?? p.type}</td>
            <td className="py-3 pr-3 text-ink-soft">{dateShort(p.paid_at ?? p.created_at)}</td>
            <td className="py-3 pr-3 font-semibold">{usd(p.amount)}</td>
            <td className="py-3 pr-3"><StatusPill status={p.status} /></td>
            {actions && <td className="py-3 text-right">{actions(p)}</td>}
          </tr>))}</tbody>
      </table>
    </div>
  )
}
