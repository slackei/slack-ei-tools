import Link from 'next/link'
import { Activity, Crown, DollarSign, KeyRound, TrendingUp } from 'lucide-react'
import { requireAdminPageUser } from '@/lib/auth/admin'
import { getAdminOverviewStats } from '@/lib/license/admin'
import { AdminHeader } from '@/components/admin-header'

export const dynamic = 'force-dynamic'

function formatCurrency(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase()
    }).format(cents / 100)
  } catch {
    return `$${(cents / 100).toFixed(2)}`
  }
}

export default async function AdminOverviewPage() {
  const admin = await requireAdminPageUser()
  const data = await getAdminOverviewStats()
  const { metrics } = data

  const totalActivePaid = metrics.activeBasicLicenses + metrics.activeProLicenses
  const proSharePct =
    totalActivePaid > 0 ? Math.round((metrics.activeProLicenses / totalActivePaid) * 100) : 0

  return (
    <div className="space-y-6">
      <AdminHeader email={admin.email} />

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-(--border) bg-(--surface) p-5">
          <div className="flex items-center justify-between text-xs text-(--fg-muted)">
            <span>Total Paid Revenue</span>
            <DollarSign className="size-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {formatCurrency(metrics.totalRevenueCents, metrics.currency)}
          </div>
          <div className="mt-1 text-[11px] text-(--fg-muted)">
            {metrics.paidOrdersCount} paid orders · {metrics.refundedOrDisputedCount}{' '}
            refunded/disputed
          </div>
        </div>

        <div className="rounded-2xl border border-(--border) bg-(--surface) p-5">
          <div className="flex items-center justify-between text-xs text-(--fg-muted)">
            <span>Active Licenses</span>
            <KeyRound className="size-4 text-(--accent)" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{totalActivePaid}</div>
          <div className="mt-1 text-[11px] text-(--fg-muted)">
            Basic: <strong className="text-(--fg)">{metrics.activeBasicLicenses}</strong> · Pro:{' '}
            <strong className="text-(--accent-cyan)">{metrics.activeProLicenses}</strong> (
            {proSharePct}% Pro)
          </div>
        </div>

        <div className="rounded-2xl border border-(--border) bg-(--surface) p-5">
          <div className="flex items-center justify-between text-xs text-(--fg-muted)">
            <span>Basic → Pro Upgrades</span>
            <TrendingUp className="size-4 text-(--accent-cyan)" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{metrics.upgradeToProCount}</div>
          <div className="mt-1 text-[11px] text-(--fg-muted)">
            In-place Stripe difference upgrades
          </div>
        </div>

        <div className="rounded-2xl border border-(--border) bg-(--surface) p-5">
          <div className="flex items-center justify-between text-xs text-(--fg-muted)">
            <span>7-Day Activations</span>
            <Activity className="size-4 text-amber-300" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{metrics.activationsLast7Days}</div>
          <div className="mt-1 text-[11px] text-(--fg-muted)">
            {metrics.activationsLast7Days - metrics.offlineActivationsLast7Days} online ·{' '}
            {metrics.offlineActivationsLast7Days} air-gapped offline
          </div>
        </div>
      </div>

      {/* Tables: Recent Activations + Recent Audit Logs */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="overflow-hidden rounded-2xl border border-(--border) bg-(--surface) lg:col-span-7">
          <div className="flex items-center justify-between border-b border-(--border) px-5 py-3.5">
            <h2 className="text-sm font-semibold text-white">Recent 7-Day Activations</h2>
            <Link
              href="/admin/licenses"
              className="text-xs font-medium text-(--accent) hover:underline"
            >
              Manage Licenses →
            </Link>
          </div>
          {data.recentActivations.length === 0 ? (
            <div className="py-10 text-center text-xs text-(--fg-muted)">
              No device activations recorded in the past 7 days.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-(--border) bg-(--bg)/50 text-[10px] text-(--fg-muted) uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Customer / Key</th>
                    <th className="px-4 py-2.5">Device</th>
                    <th className="px-4 py-2.5">Mode</th>
                    <th className="px-4 py-2.5 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-(--border)">
                  {data.recentActivations.map((act) => (
                    <tr key={act.id} className="hover:bg-(--bg)/30">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5 font-medium text-white">
                          {act.edition === 'pro' && (
                            <Crown className="size-3 text-(--accent-cyan)" />
                          )}
                          <span>{act.customerEmail}</span>
                        </div>
                        <div className="font-mono text-[10px] text-(--fg-muted)">
                          {act.licenseKey}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-mono text-[11px] text-(--fg)">
                          {act.machineIdShort}
                        </div>
                        <div className="text-[10px] text-(--fg-muted)">
                          {act.platform || 'unknown'} · v{act.appVersion || '1.0.0'}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="rounded-full border border-(--border) bg-(--bg) px-2 py-0.5 text-[10px] text-(--fg-muted)">
                          {act.activationMode}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap text-[11px] text-(--fg-muted)">
                        {new Date(act.activatedAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="overflow-hidden rounded-2xl border border-(--border) bg-(--surface) lg:col-span-5">
          <div className="border-b border-(--border) px-5 py-3.5">
            <h2 className="text-sm font-semibold text-white">Recent Audit Logs</h2>
          </div>
          {data.recentAuditLogs.length === 0 ? (
            <div className="py-10 text-center text-xs text-(--fg-muted)">
              No audit events recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-(--border)">
              {data.recentAuditLogs.map((log) => (
                <div key={log.id} className="px-4 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-(--bg) px-2 py-0.5 font-mono text-[10px] font-semibold text-(--accent) uppercase">
                      {log.action}
                    </span>
                    <span className="text-[10px] text-(--fg-muted)">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-white">{log.licenseKey}</div>
                  <div className="mt-0.5 text-[10px] text-(--fg-muted)">
                    Actor: {log.actorType} {log.actorId ? `(${log.actorId})` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
