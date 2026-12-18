'use client'

import * as React from 'react'
import {
  Ban,
  CalendarPlus,
  Check,
  Copy,
  Crown,
  History,
  KeyRound,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Unlink,
  X
} from 'lucide-react'
import type { AdminLicenseItemDto } from '@/lib/license/admin'

interface AuditLogItem {
  id: string
  actorType: string
  actorId: string | null
  action: string
  metadata: Record<string, unknown> | null
  createdAt: string
}

export function AdminLicensesClient({
  initialLicenses
}: {
  initialLicenses: AdminLicenseItemDto[]
}) {
  const [licenses, setLicenses] = React.useState<AdminLicenseItemDto[]>(initialLicenses)
  const [query, setQuery] = React.useState('')
  const [searching, setSearching] = React.useState(false)
  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [feedback, setFeedback] = React.useState<{ type: 'ok' | 'err'; msg: string } | null>(null)
  const [copiedId, setCopiedId] = React.useState<string | null>(null)

  // Manual issue modal
  const [issueOpen, setIssueOpen] = React.useState(false)
  const [issueEmail, setIssueEmail] = React.useState('')
  const [issueName, setIssueName] = React.useState('')
  const [issueEdition, setIssueEdition] = React.useState<'basic' | 'pro'>('pro')
  const [issueDays, setIssueDays] = React.useState('365')
  const [issueNotes, setIssueNotes] = React.useState('')
  const [issueSendEmail, setIssueSendEmail] = React.useState(true)
  const [issuing, setIssuing] = React.useState(false)

  // Audit log modal
  const [auditTarget, setAuditTarget] = React.useState<AdminLicenseItemDto | null>(null)
  const [auditLogs, setAuditLogs] = React.useState<AuditLogItem[]>([])
  const [loadingAudit, setLoadingAudit] = React.useState(false)

  const runSearch = React.useCallback(async (q: string) => {
    setSearching(true)
    try {
      const res = await fetch(`/api/admin/licenses?q=${encodeURIComponent(q)}`, {
        cache: 'no-store'
      })
      const json = (await res.json()) as {
        ok: boolean
        licenses?: AdminLicenseItemDto[]
        error?: string
      }
      if (res.ok && json.ok && json.licenses) {
        setLicenses(json.licenses)
      }
    } finally {
      setSearching(false)
    }
  }, [])

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    void runSearch(query)
  }

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIssuing(true)
    setFeedback(null)
    try {
      const res = await fetch('/api/admin/licenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerEmail: issueEmail.trim(),
          customerName: issueName.trim() || undefined,
          edition: issueEdition,
          updatesDays: Math.max(1, Number(issueDays) || 365),
          notes: issueNotes.trim() || undefined,
          sendEmail: issueSendEmail
        })
      })
      const json = (await res.json()) as { ok: boolean; licenseKey?: string; error?: string }
      if (!res.ok || !json.ok) {
        setFeedback({ type: 'err', msg: json.error || 'Failed to issue manual license' })
        return
      }
      setIssueOpen(false)
      setIssueEmail('')
      setIssueName('')
      setIssueNotes('')
      setFeedback({
        type: 'ok',
        msg: `Issued ${issueEdition.toUpperCase()} license ${json.licenseKey} for ${issueEmail.trim()}`
      })
      await runSearch(query)
    } finally {
      setIssuing(false)
    }
  }

  const handleMutate = async (licenseId: string, body: Record<string, unknown>, label: string) => {
    setBusyId(`${licenseId}:${label}`)
    setFeedback(null)
    try {
      const res = await fetch(`/api/admin/licenses/${licenseId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      const json = (await res.json()) as { ok: boolean; error?: string }
      if (!res.ok || !json.ok) {
        setFeedback({ type: 'err', msg: json.error || `Failed: ${label}` })
        return
      }
      setFeedback({ type: 'ok', msg: `Applied "${label}" successfully.` })
      await runSearch(query)
    } finally {
      setBusyId(null)
    }
  }

  const openAuditModal = async (lic: AdminLicenseItemDto) => {
    setAuditTarget(lic)
    setAuditLogs([])
    setLoadingAudit(true)
    try {
      const res = await fetch(`/api/admin/licenses/${lic.id}/logs`, { cache: 'no-store' })
      const json = (await res.json()) as { ok: boolean; logs?: AuditLogItem[] }
      if (res.ok && json.ok && json.logs) {
        setAuditLogs(json.logs)
      }
    } finally {
      setLoadingAudit(false)
    }
  }

  return (
    <div className="space-y-5">
      {/* Toolbar: Search + Manual Issue */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <form onSubmit={handleSearchSubmit} className="flex flex-1 gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-(--fg-muted)" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search email, License Key, Machine ID, or Stripe PI / Session ID..."
              className="w-full rounded-lg border border-(--border) bg-(--surface) py-2 pr-3 pl-9 text-xs text-white placeholder:text-(--fg-muted)/60 focus:border-(--accent) focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-4 py-2 text-xs font-medium text-white hover:border-(--accent)/60"
          >
            {searching ? <Loader2 className="size-3.5 animate-spin" /> : 'Search'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => setIssueOpen(true)}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-(--accent) px-4 py-2 text-xs font-semibold text-[#111524] hover:opacity-90"
        >
          <Plus className="size-4" />
          Issue Manual License
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
            feedback.type === 'ok'
              ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-400/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          <span>{feedback.msg}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* License Results Table */}
      <div className="overflow-hidden rounded-2xl border border-(--border) bg-(--surface)">
        {licenses.length === 0 ? (
          <div className="py-12 text-center text-xs text-(--fg-muted)">
            No matching licenses found.
          </div>
        ) : (
          <div className="divide-y divide-(--border)">
            {licenses.map((lic) => (
              <div key={lic.id} className="space-y-3 p-4 hover:bg-(--bg)/25">
                <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          lic.edition === 'pro'
                            ? 'border-sky-400/40 bg-sky-500/15 text-(--accent-cyan)'
                            : 'border-indigo-400/40 bg-indigo-500/15 text-(--accent)'
                        }`}
                      >
                        {lic.edition === 'pro' ? (
                          <Crown className="size-2.5" />
                        ) : (
                          <Sparkles className="size-2.5" />
                        )}
                        {lic.edition}
                      </span>

                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          lic.status === 'active'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : lic.status === 'suspended'
                              ? 'bg-amber-500/15 text-amber-200'
                              : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {lic.status}
                      </span>

                      <code className="font-mono text-xs font-bold text-white">
                        {lic.licenseKey}
                      </code>

                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(lic.licenseKey)
                          setCopiedId(lic.id)
                          window.setTimeout(() => setCopiedId(null), 1500)
                        }}
                        className="cursor-pointer text-(--fg-muted) hover:text-white"
                        title="Copy license key"
                      >
                        {copiedId === lic.id ? (
                          <Check className="size-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-(--fg-muted)">
                      <strong className="font-medium text-(--fg)">{lic.customer.email}</strong>
                      {lic.customer.name && <span>({lic.customer.name})</span>}
                      <span>·</span>
                      <span>
                        Updates until:{' '}
                        <strong className={lic.updatesExpired ? 'text-amber-300' : 'text-(--fg)'}>
                          {lic.updatesUntil.slice(0, 10)}
                        </strong>
                      </span>
                      <span>·</span>
                      <span>
                        Web unbinds: {lic.usedAnnualUnbinds}/{lic.maxAnnualUnbinds}
                      </span>
                      {lic.activeDevice && (
                        <>
                          <span>·</span>
                          <span className="font-mono text-[11px] text-emerald-300">
                            Bound: {lic.activeDevice.machineIdShort} ({lic.activeDevice.activationMode})
                          </span>
                        </>
                      )}
                    </div>

                    {lic.notes && (
                      <div className="text-[11px] text-(--fg-muted)/85">Note: {lic.notes}</div>
                    )}
                  </div>

                  {/* Quick Operator Actions */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {lic.activeDevice && (
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() =>
                          void handleMutate(
                            lic.id,
                            { operation: 'force_unbind' },
                            'Admin Force Unbind'
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-(--border) bg-(--bg) px-2.5 py-1.5 text-[11px] text-(--fg) hover:border-(--accent)/60"
                      >
                        <Unlink className="size-3" />
                        Unbind Seat
                      </button>
                    )}

                    {lic.usedAnnualUnbinds > 0 && (
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() =>
                          void handleMutate(
                            lic.id,
                            { operation: 'reset_unbinds' },
                            'Reset Unbind Quota'
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-(--border) bg-(--bg) px-2.5 py-1.5 text-[11px] text-(--fg) hover:border-(--accent)/60"
                      >
                        <RotateCcw className="size-3" />
                        Reset Unbinds
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() =>
                        void handleMutate(
                          lic.id,
                          { operation: 'extend_updates', days: 365 },
                          'Extend +1Y Updates'
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-(--border) bg-(--bg) px-2.5 py-1.5 text-[11px] text-(--fg) hover:border-(--accent)/60"
                    >
                      <CalendarPlus className="size-3" />
                      +1Y Updates
                    </button>

                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() =>
                        void handleMutate(
                          lic.id,
                          {
                            operation: 'set_edition',
                            edition: lic.edition === 'basic' ? 'pro' : 'basic'
                          },
                          lic.edition === 'basic' ? 'Set Edition Pro' : 'Set Edition Basic'
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-(--border) bg-(--bg) px-2.5 py-1.5 text-[11px] text-(--fg) hover:border-(--accent)/60"
                    >
                      <Crown className="size-3" />
                      {lic.edition === 'basic' ? '→ Pro' : '→ Basic'}
                    </button>

                    {lic.status === 'active' ? (
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() =>
                          void handleMutate(
                            lic.id,
                            { operation: 'set_status', status: 'revoked', reason: 'Admin revoke' },
                            'Revoke License'
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-400/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200 hover:bg-rose-500/20"
                      >
                        <Ban className="size-3" />
                        Revoke
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() =>
                          void handleMutate(
                            lic.id,
                            { operation: 'set_status', status: 'active', reason: 'Admin restore' },
                            'Restore License'
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200 hover:bg-emerald-500/20"
                      >
                        <ShieldCheck className="size-3" />
                        Restore
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void openAuditModal(lic)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-(--border) bg-(--bg) px-2.5 py-1.5 text-[11px] text-(--fg-muted) hover:text-white"
                    >
                      <History className="size-3" />
                      Logs
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Issue Manual License Modal */}
      {issueOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-(--border) bg-(--surface) p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold text-white">
                <KeyRound className="size-4 text-(--accent)" />
                Issue Manual License
              </h3>
              <button
                type="button"
                onClick={() => setIssueOpen(false)}
                className="cursor-pointer text-(--fg-muted) hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleIssueSubmit} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-(--fg)">Customer Email</label>
                <input
                  type="email"
                  required
                  value={issueEmail}
                  onChange={(e) => setIssueEmail(e.target.value)}
                  placeholder="buyer@enterprise.com"
                  className="w-full rounded-lg border border-(--border) bg-(--bg) px-3 py-2 text-xs text-white focus:border-(--accent) focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-(--fg)">
                  Customer Name (Optional)
                </label>
                <input
                  type="text"
                  value={issueName}
                  onChange={(e) => setIssueName(e.target.value)}
                  placeholder="Acme Corp IT"
                  className="w-full rounded-lg border border-(--border) bg-(--bg) px-3 py-2 text-xs text-white focus:border-(--accent) focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-(--fg)">Edition</label>
                  <select
                    value={issueEdition}
                    onChange={(e) => setIssueEdition(e.target.value as 'basic' | 'pro')}
                    className="w-full rounded-lg border border-(--border) bg-(--bg) px-3 py-2 text-xs text-white focus:border-(--accent) focus:outline-none"
                  >
                    <option value="basic">Basic</option>
                    <option value="pro">Pro</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-(--fg)">
                    Free Updates (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    required
                    value={issueDays}
                    onChange={(e) => setIssueDays(e.target.value)}
                    className="w-full rounded-lg border border-(--border) bg-(--bg) px-3 py-2 text-xs text-white focus:border-(--accent) focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-(--fg)">
                  Internal Notes (e.g. Wire Transfer PO#, Reviewer Gift)
                </label>
                <input
                  type="text"
                  value={issueNotes}
                  onChange={(e) => setIssueNotes(e.target.value)}
                  placeholder="Invoice #PO-2026-009"
                  className="w-full rounded-lg border border-(--border) bg-(--bg) px-3 py-2 text-xs text-white focus:border-(--accent) focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-(--fg)">
                <input
                  type="checkbox"
                  checked={issueSendEmail}
                  onChange={(e) => setIssueSendEmail(e.target.checked)}
                />
                Send fulfillment email with License Key &amp; activation link
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIssueOpen(false)}
                  className="cursor-pointer rounded-lg border border-(--border) px-3.5 py-2 text-xs text-(--fg-muted)"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={issuing}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-(--accent) px-4 py-2 text-xs font-semibold text-[#111524] disabled:opacity-60"
                >
                  {issuing && <Loader2 className="size-3.5 animate-spin" />}
                  Generate &amp; Save Key
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Audit Log Inspection Modal */}
      {auditTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="flex max-h-[80vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-(--border) bg-(--surface) shadow-2xl">
            <div className="flex items-center justify-between border-b border-(--border) px-5 py-4">
              <div>
                <h3 className="text-sm font-bold text-white">Audit Trail</h3>
                <p className="font-mono text-[11px] text-(--fg-muted)">{auditTarget.licenseKey}</p>
              </div>
              <button
                type="button"
                onClick={() => setAuditTarget(null)}
                className="cursor-pointer text-(--fg-muted) hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {loadingAudit ? (
                <div className="flex items-center justify-center py-10 text-xs text-(--fg-muted)">
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  Loading audit logs...
                </div>
              ) : auditLogs.length === 0 ? (
                <div className="py-10 text-center text-xs text-(--fg-muted)">No logs yet.</div>
              ) : (
                <div className="space-y-3">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-lg border border-(--border) bg-(--bg) p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] font-bold text-(--accent) uppercase">
                          {log.action}
                        </span>
                        <span className="text-[10px] text-(--fg-muted)">
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-(--fg-muted)">
                        {log.actorType} {log.actorId ? `· ${log.actorId}` : ''}
                      </div>
                      {log.metadata && (
                        <pre className="mt-2 overflow-x-auto rounded bg-(--surface) p-2 font-mono text-[10px] text-(--fg)">
                          {JSON.stringify(log.metadata, null, 2)}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
