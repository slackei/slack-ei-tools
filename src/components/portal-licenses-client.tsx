'use client'

import * as React from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  Check,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Laptop,
  Loader2,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Unlink,
  WifiOff,
  X
} from 'lucide-react'
import type { PortalLicenseDto, PortalSummaryDto } from '@/lib/license/portal'

const UPGRADE_PRO_PRICE = process.env.NEXT_PUBLIC_PRICE_UPGRADE_PRO_DISPLAY || '$40'
const RENEW_BASIC_PRICE = process.env.NEXT_PUBLIC_PRICE_RENEW_BASIC_DISPLAY || '$19'
const RENEW_PRO_PRICE = process.env.NEXT_PUBLIC_PRICE_RENEW_PRO_DISPLAY || '$39'

function maskKey(key: string): string {
  const parts = key.split('-')
  if (parts.length >= 4) {
    return `${parts[0]}-${parts[1]}-••••-••••-${parts[parts.length - 1]}`
  }
  return `${key.slice(0, 6)}••••${key.slice(-4)}`
}

export function PortalLicensesClient({ initialData }: { initialData: PortalSummaryDto }) {
  const [summary, setSummary] = React.useState<PortalSummaryDto>(initialData)
  const [revealedKeys, setRevealedKeys] = React.useState<Record<string, boolean>>({})
  const [copiedKeyId, setCopiedKeyId] = React.useState<string | null>(null)
  const [busyAction, setBusyAction] = React.useState<string | null>(null)
  const [bannerError, setBannerError] = React.useState('')
  const [bannerSuccess, setBannerSuccess] = React.useState('')

  // Rename device inline state
  const [editingDeviceLicId, setEditingDeviceLicId] = React.useState<string | null>(null)
  const [deviceLabelInput, setDeviceLabelInput] = React.useState('')

  // Force Unbind confirmation modal
  const [unbindTarget, setUnbindTarget] = React.useState<PortalLicenseDto | null>(null)

  // Offline Token modal
  const [offlineTarget, setOfflineTarget] = React.useState<PortalLicenseDto | null>(null)
  const [offlineMachineId, setOfflineMachineId] = React.useState('')
  const [offlineVersion, setOfflineVersion] = React.useState(
    initialData.releases[0]?.version || '1.0.0'
  )
  const [offlineLabel, setOfflineLabel] = React.useState('')
  const [offlineResultToken, setOfflineResultToken] = React.useState<string | null>(null)
  const [offlineError, setOfflineError] = React.useState('')
  const [copiedOffline, setCopiedOffline] = React.useState(false)

  const refreshSummary = React.useCallback(async () => {
    const res = await fetch('/api/portal/summary', { cache: 'no-store' })
    const json = (await res.json()) as { ok: boolean } & PortalSummaryDto
    if (res.ok && json.ok) {
      setSummary({
        user: json.user,
        licenses: json.licenses,
        orders: json.orders,
        releases: json.releases
      })
    }
  }, [])

  const handleCopyKey = async (lic: PortalLicenseDto) => {
    await navigator.clipboard.writeText(lic.licenseKey)
    setCopiedKeyId(lic.id)
    window.setTimeout(() => setCopiedKeyId(null), 2000)
  }

  const handleSaveDeviceLabel = async (licenseId: string) => {
    setBusyAction(`label:${licenseId}`)
    setBannerError('')
    try {
      const res = await fetch(`/api/portal/licenses/${licenseId}/device`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceLabel: deviceLabelInput })
      })
      const json = (await res.json()) as { ok: boolean; error?: string }
      if (!res.ok || !json.ok) {
        setBannerError(json.error || 'Failed to update device label.')
        return
      }
      setEditingDeviceLicId(null)
      await refreshSummary()
    } finally {
      setBusyAction(null)
    }
  }

  const handleConfirmUnbind = async () => {
    if (!unbindTarget) return
    setBusyAction(`unbind:${unbindTarget.id}`)
    setBannerError('')
    setBannerSuccess('')
    try {
      const res = await fetch(`/api/portal/licenses/${unbindTarget.id}/unbind`, {
        method: 'POST'
      })
      const json = (await res.json()) as {
        ok: boolean
        remainingAnnualUnbinds?: number
        error?: string
      }
      if (!res.ok || !json.ok) {
        setBannerError(json.error || 'Failed to unbind device.')
        setUnbindTarget(null)
        return
      }
      setUnbindTarget(null)
      setBannerSuccess(
        `Device unbound successfully. Your 1/1 seat is now free to activate on a new computer (${json.remainingAnnualUnbinds ?? 0} annual web force-unbinds remaining).`
      )
      await refreshSummary()
    } finally {
      setBusyAction(null)
    }
  }

  const handleStartCheckoutAction = async (
    licenseId: string,
    action: 'upgrade_pro' | 'renew_updates'
  ) => {
    setBusyAction(`${action}:${licenseId}`)
    setBannerError('')
    try {
      const res = await fetch(`/api/portal/licenses/${licenseId}/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action })
      })
      const json = (await res.json()) as { ok: boolean; url?: string; error?: string }
      if (!res.ok || !json.ok || !json.url) {
        setBannerError(json.error || 'Unable to launch Stripe Checkout.')
        setBusyAction(null)
        return
      }
      window.location.href = json.url
    } catch (error) {
      setBannerError(error instanceof Error ? error.message : 'Network error')
      setBusyAction(null)
    }
  }

  const openOfflineModal = (lic: PortalLicenseDto) => {
    setOfflineTarget(lic)
    setOfflineMachineId(lic.activeDevice?.machineId || '')
    setOfflineLabel(lic.activeDevice?.deviceLabel || '')
    setOfflineVersion(summary.releases[0]?.version || '1.0.0')
    setOfflineResultToken(null)
    setOfflineError('')
    setCopiedOffline(false)
  }

  const handleGenerateOfflineToken = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!offlineTarget) return
    setBusyAction(`offline:${offlineTarget.id}`)
    setOfflineError('')
    try {
      const res = await fetch(`/api/portal/licenses/${offlineTarget.id}/offline-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          machineId: offlineMachineId.trim(),
          appVersion: offlineVersion.trim(),
          deviceLabel: offlineLabel.trim() || undefined
        })
      })
      const json = (await res.json()) as { ok: boolean; token?: string; error?: string }
      if (!res.ok || !json.ok || !json.token) {
        setOfflineError(json.error || 'Unable to generate offline certificate.')
        return
      }
      setOfflineResultToken(json.token)
      await refreshSummary()
    } catch (error) {
      setOfflineError(error instanceof Error ? error.message : 'Network error')
    } finally {
      setBusyAction(null)
    }
  }

  const handleDownloadOfflineTxt = () => {
    if (!offlineResultToken || !offlineTarget) return
    const blob = new Blob([`${offlineResultToken}\n`], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `thread-ei-${offlineTarget.edition}-offline-license.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      {bannerError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <span>{bannerError}</span>
          <button type="button" onClick={() => setBannerError('')} className="cursor-pointer">
            <X className="size-4" />
          </button>
        </div>
      )}

      {bannerSuccess && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          <span>{bannerSuccess}</span>
          <button type="button" onClick={() => setBannerSuccess('')} className="cursor-pointer">
            <X className="size-4" />
          </button>
        </div>
      )}

      {summary.licenses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-(--border) bg-(--surface)/70 p-12 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-(--accent)/15 text-(--accent)">
            <KeyRound className="size-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-white">No Licenses Found Yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-(--fg-muted)">
            We didn&apos;t find any Thread EI licenses linked to{' '}
            <strong className="text-(--fg)">{summary.user.email}</strong>. If you purchased with a
            different email address, sign out and sign in with that billing email.
          </p>
          <div className="mt-6">
            <Link
              href="/pricing"
              className="inline-flex items-center gap-2 rounded-lg bg-(--accent) px-4 py-2.5 text-xs font-semibold text-[#111524]"
            >
              View Basic &amp; Pro Plans
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {summary.licenses.map((lic) => {
            const revealed = Boolean(revealedKeys[lic.id])
            const updatesDate = lic.updatesUntil.slice(0, 10)
            const deepLink = `threadei://activate?key=${encodeURIComponent(lic.licenseKey)}`
            const renewPrice = lic.edition === 'pro' ? RENEW_PRO_PRICE : RENEW_BASIC_PRICE

            return (
              <div
                key={lic.id}
                className="overflow-hidden rounded-2xl border border-(--border) bg-(--surface) shadow-md shadow-black/15"
              >
                {/* License Header */}
                <div className="flex flex-col justify-between gap-4 border-b border-(--border) p-5 sm:flex-row sm:items-center">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wider uppercase ${
                          lic.edition === 'pro'
                            ? 'border-sky-400/40 bg-sky-500/15 text-(--accent-cyan)'
                            : 'border-indigo-400/40 bg-indigo-500/15 text-(--accent)'
                        }`}
                      >
                        {lic.edition === 'pro' ? (
                          <Crown className="size-3" />
                        ) : (
                          <Sparkles className="size-3" />
                        )}
                        {lic.edition}
                      </span>

                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          lic.status === 'active'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {lic.status}
                      </span>

                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          lic.updatesExpired
                            ? 'bg-amber-500/15 text-amber-200'
                            : 'bg-(--bg) text-(--fg-muted)'
                        }`}
                      >
                        {lic.updatesExpired
                          ? `Updates expired ${updatesDate} (perpetual fallback active)`
                          : `Free updates until ${updatesDate}`}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <code className="rounded-md border border-(--border) bg-(--bg) px-3 py-1.5 font-mono text-sm font-bold text-white">
                        {revealed ? lic.licenseKey : maskKey(lic.licenseKey)}
                      </code>
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedKeys((prev) => ({ ...prev, [lic.id]: !prev[lic.id] }))
                        }
                        title={revealed ? 'Hide key' : 'Reveal key'}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-(--border) bg-(--bg) px-2.5 py-1.5 text-xs text-(--fg-muted) hover:text-white"
                      >
                        {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyKey(lic)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-(--border) bg-(--bg) px-2.5 py-1.5 text-xs text-(--fg) hover:border-(--accent)/60"
                      >
                        {copiedKeyId === lic.id ? (
                          <Check className="size-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                        {copiedKeyId === lic.id ? 'Copied' : 'Copy'}
                      </button>
                      {lic.status === 'active' && (
                        <a
                          href={deepLink}
                          className="inline-flex items-center gap-1 rounded-md bg-(--accent)/15 px-2.5 py-1.5 text-xs font-medium text-(--accent) hover:bg-(--accent)/25"
                        >
                          <ExternalLink className="size-3.5" />
                          Open in Thread EI
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Upgrade / Renew Actions */}
                  {lic.status === 'active' && (
                    <div className="flex flex-col items-start gap-1.5 sm:items-end">
                      <div className="flex flex-wrap items-center gap-2">
                        {lic.edition === 'basic' && (
                          <button
                            type="button"
                            disabled={busyAction !== null || lic.updatesExpired}
                            title={
                              lic.updatesExpired
                                ? 'Renew 1-year updates first to unlock the $40 Pro upgrade'
                                : 'Upgrade to Pro and reset your updates window to a full 1 year from today'
                            }
                            onClick={() => void handleStartCheckoutAction(lic.id, 'upgrade_pro')}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-(--accent) px-3.5 py-2 text-xs font-semibold text-[#111524] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {busyAction === `upgrade_pro:${lic.id}` ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Crown className="size-3.5" />
                            )}
                            Upgrade to Pro ({UPGRADE_PRO_PRICE})
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleStartCheckoutAction(lic.id, 'renew_updates')}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-(--border) bg-(--bg) px-3.5 py-2 text-xs font-medium text-white hover:border-(--accent)/60 disabled:opacity-60"
                        >
                          {busyAction === `renew_updates:${lic.id}` ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="size-3.5" />
                          )}
                          Renew +1Y Updates ({renewPrice})
                        </button>
                      </div>
                      {lic.edition === 'basic' && lic.updatesExpired && (
                        <span className="text-[11px] text-amber-300/90">
                          Renew updates first to unlock {UPGRADE_PRO_PRICE} Pro upgrade, or{' '}
                          <Link href="/pricing?edition=pro" className="underline hover:text-white">
                            buy Pro directly
                          </Link>
                          .
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Device Seat Section (1/1 Strict Binding + Offline Activation) */}
                <div className="space-y-4 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Laptop className="size-4 text-(--accent)" />
                      <span>
                        Bound Device ({lic.activeDevice ? 1 : 0} / {lic.maxSeats} Seat Used)
                      </span>
                    </div>

                    {lic.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => openOfflineModal(lic)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-(--border) bg-(--bg) px-3 py-1.5 text-xs font-medium text-(--fg) hover:border-(--accent)/60 hover:text-white"
                      >
                        <WifiOff className="size-3.5 text-(--accent-cyan)" />
                        Air-Gapped Offline Token (THREADEI1)
                      </button>
                    )}
                  </div>

                  {lic.activeDevice ? (
                    <div className="flex flex-col justify-between gap-4 rounded-xl border border-(--border) bg-(--bg)/70 p-4 sm:flex-row sm:items-center">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {editingDeviceLicId === lic.id ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={deviceLabelInput}
                                onChange={(e) => setDeviceLabelInput(e.target.value)}
                                placeholder="e.g., Work MacBook Pro"
                                className="rounded border border-(--accent) bg-(--surface) px-2 py-1 text-xs text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={busyAction === `label:${lic.id}`}
                                onClick={() => void handleSaveDeviceLabel(lic.id)}
                                className="cursor-pointer rounded bg-(--accent) px-2 py-1 text-[11px] font-semibold text-[#111524]"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDeviceLicId(null)}
                                className="cursor-pointer rounded border border-(--border) px-2 py-1 text-[11px] text-(--fg-muted)"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <>
                              <span className="text-sm font-semibold text-white">
                                {lic.activeDevice.deviceLabel || 'Unnamed Device'}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDeviceLicId(lic.id)
                                  setDeviceLabelInput(lic.activeDevice?.deviceLabel || '')
                                }}
                                title="Rename device"
                                className="cursor-pointer text-(--fg-muted) hover:text-white"
                              >
                                <Pencil className="size-3" />
                              </button>
                            </>
                          )}

                          <code className="rounded bg-(--surface) px-2 py-0.5 font-mono text-[11px] text-(--fg)">
                            {lic.activeDevice.machineIdShort}
                          </code>

                          <span className="rounded-full border border-(--border) bg-(--surface) px-2 py-0.5 text-[10px] text-(--fg-muted)">
                            {lic.activeDevice.activationMode === 'offline_token'
                              ? 'Offline Certificate'
                              : 'Online Activation'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-(--fg-muted)">
                          <span>Platform: {lic.activeDevice.platform || 'unknown'}</span>
                          <span>·</span>
                          <span>Version: v{lic.activeDevice.appVersion || '1.0.0'}</span>
                          <span>·</span>
                          <span>
                            Activated: {new Date(lic.activeDevice.activatedAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
                        <button
                          type="button"
                          onClick={() => setUnbindTarget(lic)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
                        >
                          <Unlink className="size-3.5" />
                          Force Unbind Device
                        </button>
                        <span className="text-[10px] text-(--fg-muted)">
                          {lic.remainingAnnualUnbinds} / {lic.maxAnnualUnbinds} web unbinds left
                          this year
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 rounded-xl border border-dashed border-(--border) bg-(--bg)/40 px-4 py-3.5 text-xs text-(--fg-muted)">
                      <HardDrive className="size-4 shrink-0 text-emerald-400" />
                      <span>
                        Seat available (<strong className="text-(--fg)">0 / 1</strong>). Paste your
                        license key in Thread EI, click{' '}
                        <strong className="text-(--fg)">Open in Thread EI</strong> above, or
                        generate an air-gapped offline token.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Force Unbind Confirmation Modal */}
      {unbindTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-(--border) bg-(--surface) p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300">
                <AlertTriangle className="size-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">Force Unbind Active Device?</h3>
                <p className="text-xs leading-relaxed text-(--fg-muted)">
                  If you still have access to your old computer, we recommend clicking{' '}
                  <strong className="text-(--fg)">Deactivate</strong> inside Thread EI →
                  Configuration (that frees your seat immediately without using your annual web
                  force-unbind allowance).
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-(--border) bg-(--bg) p-3 text-xs text-(--fg-muted)">
              <div>
                Device:{' '}
                <strong className="font-mono text-white">
                  {unbindTarget.activeDevice?.machineIdShort}
                </strong>
              </div>
              <div className="mt-1">
                Web force-unbind quota remaining this year:{' '}
                <strong className="text-white">
                  {unbindTarget.remainingAnnualUnbinds} / {unbindTarget.maxAnnualUnbinds}
                </strong>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUnbindTarget(null)}
                className="cursor-pointer rounded-lg border border-(--border) px-3.5 py-2 text-xs font-medium text-(--fg-muted) hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction !== null || unbindTarget.remainingAnnualUnbinds <= 0}
                onClick={() => void handleConfirmUnbind()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-50"
              >
                {busyAction === `unbind:${unbindTarget.id}` && (
                  <Loader2 className="size-3.5 animate-spin" />
                )}
                Confirm Force Unbind
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Air-Gapped Offline Token Modal */}
      {offlineTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-(--border) bg-(--surface) p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="flex items-center gap-2 text-base font-bold text-white">
                  <ShieldCheck className="size-4 text-(--accent-cyan)" />
                  Generate Air-Gapped Offline Certificate
                </h3>
                <p className="text-xs text-(--fg-muted)">
                  Bind your 1/1 seat to an offline computer and generate a signed{' '}
                  <code className="text-(--fg)">THREADEI1.</code> token verified locally.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOfflineTarget(null)}
                className="cursor-pointer text-(--fg-muted) hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>

            {offlineError && (
              <div className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {offlineError}
              </div>
            )}

            {offlineResultToken ? (
              <div className="space-y-3">
                <div className="rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                  Offline certificate signed and bound to your device! Copy or download the token
                  below and paste it into Thread EI → Configuration → Plan &amp; License → Activate.
                </div>
                <textarea
                  readOnly
                  rows={5}
                  value={offlineResultToken}
                  className="w-full rounded-lg border border-(--border) bg-(--bg) p-3 font-mono text-[11px] break-all text-white focus:outline-none"
                />
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadOfflineTxt}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-(--border) bg-(--bg) px-3.5 py-2 text-xs font-medium text-white hover:border-(--accent)/60"
                  >
                    <Download className="size-3.5" />
                    Download .txt
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(offlineResultToken)
                      setCopiedOffline(true)
                      window.setTimeout(() => setCopiedOffline(false), 2000)
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-(--accent) px-3.5 py-2 text-xs font-semibold text-[#111524]"
                  >
                    {copiedOffline ? (
                      <Check className="size-3.5" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
                    {copiedOffline ? 'Copied Token' : 'Copy Offline Token'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleGenerateOfflineToken} className="space-y-3.5">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-(--fg)">
                    Full 64-Character Device Fingerprint (from Thread EI → Configuration)
                  </label>
                  <input
                    type="text"
                    required
                    value={offlineMachineId}
                    onChange={(e) => setOfflineMachineId(e.target.value)}
                    placeholder="Paste full SHA-256 Machine ID copied from Thread EI..."
                    className="w-full rounded-lg border border-(--border) bg-(--bg) px-3 py-2 font-mono text-xs text-white placeholder:text-(--fg-muted)/50 focus:border-(--accent) focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-(--fg)">
                      Thread EI App Version
                    </label>
                    {summary.releases.length > 0 ? (
                      <select
                        value={offlineVersion}
                        onChange={(e) => setOfflineVersion(e.target.value)}
                        className="w-full rounded-lg border border-(--border) bg-(--bg) px-3 py-2 text-xs text-white focus:border-(--accent) focus:outline-none"
                      >
                        {summary.releases.map((rel) => (
                          <option key={rel.version} value={rel.version}>
                            v{rel.version} ({rel.publishedAt.slice(0, 10)})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        required
                        value={offlineVersion}
                        onChange={(e) => setOfflineVersion(e.target.value)}
                        className="w-full rounded-lg border border-(--border) bg-(--bg) px-3 py-2 text-xs text-white focus:border-(--accent) focus:outline-none"
                      />
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-(--fg)">
                      Device Label (Optional)
                    </label>
                    <input
                      type="text"
                      value={offlineLabel}
                      onChange={(e) => setOfflineLabel(e.target.value)}
                      placeholder="e.g., Intranet Workstation"
                      className="w-full rounded-lg border border-(--border) bg-(--bg) px-3 py-2 text-xs text-white placeholder:text-(--fg-muted)/50 focus:border-(--accent) focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setOfflineTarget(null)}
                    className="cursor-pointer rounded-lg border border-(--border) px-3.5 py-2 text-xs font-medium text-(--fg-muted) hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyAction !== null}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-(--accent) px-4 py-2 text-xs font-semibold text-[#111524] disabled:opacity-60"
                  >
                    {busyAction === `offline:${offlineTarget.id}` && (
                      <Loader2 className="size-3.5 animate-spin" />
                    )}
                    Bind Seat &amp; Sign Token
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
