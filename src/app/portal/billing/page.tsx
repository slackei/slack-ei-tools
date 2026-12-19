import { redirect } from 'next/navigation'
import { ExternalLink, Receipt } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth/session'
import { getCustomerPortalSummary } from '@/lib/license/portal'
import { PortalHeader } from '@/components/portal-header'

export const dynamic = 'force-dynamic'

const ORDER_LABELS: Record<string, string> = {
  new_basic: 'Thread EI Basic (Perpetual + 1Y Updates)',
  new_pro: 'Thread EI Pro (Perpetual + 1Y Updates)',
  upgrade_pro: 'Upgrade Basic → Pro (1Y Updates from Upgrade)',
  renew_updates: '1-Year Free Updates Renewal'
}

function formatAmount(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase()
    }).format(cents / 100)
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`
  }
}

export default async function CustomerBillingPage() {
  const user = await getCurrentUser()
  if (!user) {
    redirect('/portal/login')
  }

  const summary = await getCustomerPortalSummary(user.id)

  return (
    <div>
      <PortalHeader email={summary.user.email} role={summary.user.role} />

      <div className="overflow-hidden rounded-2xl border border-(--border) bg-(--surface)">
        <div className="border-b border-(--border) px-5 py-4">
          <h2 className="text-sm font-semibold text-white">Order History &amp; Stripe Invoices</h2>
          <p className="mt-0.5 text-xs text-(--fg-muted)">
            All one-time purchases, Pro upgrades, and update renewals billed to {summary.user.email}.
          </p>
        </div>

        {summary.orders.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-12 text-center text-xs text-(--fg-muted)">
            <Receipt className="size-6 opacity-60" />
            <p>No completed orders yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-(--border) bg-(--bg)/50 text-[11px] text-(--fg-muted) uppercase">
                <tr>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Description</th>
                  <th className="px-5 py-3 font-medium">Amount</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Invoice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-(--border)">
                {summary.orders.map((order) => (
                  <tr key={order.id} className="hover:bg-(--bg)/30">
                    <td className="px-5 py-3.5 whitespace-nowrap text-(--fg-muted)">
                      {new Date(order.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-white">
                      {ORDER_LABELS[order.orderType] || order.orderType}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-(--fg)">
                      {formatAmount(order.amountCents, order.currency)}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          order.status === 'paid'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {order.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {order.invoicePdfUrl ? (
                        <a
                          href={order.invoicePdfUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-(--accent) hover:underline"
                        >
                          View Invoice
                          <ExternalLink className="size-3" />
                        </a>
                      ) : (
                        <span className="text-(--fg-muted)">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
