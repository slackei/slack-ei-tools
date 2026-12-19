'use client'

import * as React from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Check, CheckCircle2, Copy, ExternalLink, KeyRound, Loader2, Receipt } from 'lucide-react'

interface SessionOrderData {
  ok: boolean
  status?: 'fulfilled' | 'pending'
  orderType?: string
  edition?: 'basic' | 'pro'
  licenseKey?: string
  email?: string
  updatesUntil?: string
  invoicePdfUrl?: string | null
  error?: string
}

function CheckoutSuccessContent() {
  const searchParams = useSearchParams()
  const sessionId = searchParams.get('session_id')

  const [data, setData] = React.useState<SessionOrderData | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [copied, setCopied] = React.useState(false)

  React.useEffect(() => {
    if (!sessionId) {
      setData({ ok: false, error: 'Missing checkout session_id in URL.' })
      setLoading(false)
      return
    }

    let cancelled = false
    let attempts = 0

    const poll = async () => {
      attempts += 1
      try {
        const res = await fetch(`/api/checkout/session?session_id=${encodeURIComponent(sessionId)}`)
        const json = (await res.json()) as SessionOrderData
        if (cancelled) return

        if (json.ok && json.status === 'pending' && attempts < 8) {
          window.setTimeout(() => void poll(), 1500)
          return
        }

        setData(json)
        setLoading(false)
      } catch (error) {
        if (cancelled) return
        setData({
          ok: false,
          error: error instanceof Error ? error.message : 'Unable to verify order status.'
        })
        setLoading(false)
      }
    }

    void poll()
    return () => {
      cancelled = true
    }
  }, [sessionId])

  const handleCopy = async () => {
    if (!data?.licenseKey) return
    await navigator.clipboard.writeText(data.licenseKey)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  if (loading) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center gap-3 rounded-2xl border border-(--border) bg-(--surface) p-10 text-center">
        <Loader2 className="size-8 animate-spin text-(--accent)" />
        <h1 className="text-lg font-semibold text-white">Finalizing your Thread EI license...</h1>
        <p className="text-xs text-(--fg-muted)">
          Confirming payment with Stripe and issuing your license key.
        </p>
      </div>
    )
  }

  if (!data?.ok || !data.licenseKey) {
    return (
      <div className="mx-auto max-w-lg space-y-4 rounded-2xl border border-rose-400/35 bg-(--surface) p-8 text-center">
        <h1 className="text-lg font-semibold text-white">Unable to Load Order</h1>
        <p className="text-xs text-rose-200">{data?.error || 'Order details not available yet.'}</p>
        <p className="text-xs text-(--fg-muted)">
          If your payment succeeded, your license key will also arrive via email shortly and appear
          in your Customer Portal.
        </p>
        <div className="pt-2">
          <Link
            href="/portal"
            className="inline-flex items-center gap-1.5 rounded-lg bg-(--accent) px-4 py-2 text-xs font-semibold text-[#111524]"
          >
            Go to Customer Portal
          </Link>
        </div>
      </div>
    )
  }

  const deepLinkUrl = `threadei://activate?key=${encodeURIComponent(data.licenseKey)}`
  const editionLabel = data.edition === 'pro' ? 'Pro' : 'Basic'
  const updatesDate = data.updatesUntil ? data.updatesUntil.slice(0, 10) : ''

  return (
    <div className="mx-auto max-w-xl space-y-6 rounded-2xl border border-(--border) bg-(--surface) p-8 shadow-xl shadow-black/25">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
          <CheckCircle2 className="size-5" />
        </div>
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-white">
            Payment Confirmed — Thread EI {editionLabel} Ready!
          </h1>
          <p className="text-xs text-(--fg-muted)">
            A copy of your license key and receipt has been sent to{' '}
            <strong className="text-(--fg)">{data.email}</strong>.
          </p>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-(--border) bg-(--bg) p-4">
        <div className="flex items-center justify-between text-[11px] font-medium tracking-wider text-(--fg-muted) uppercase">
          <span className="inline-flex items-center gap-1.5">
            <KeyRound className="size-3.5 text-(--accent)" />
            Your License Key
          </span>
          <span>Free updates until {updatesDate}</span>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <code className="truncate font-mono text-base font-bold text-white">
            {data.licenseKey}
          </code>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-(--border) bg-(--surface) px-3 py-1.5 text-xs font-medium text-(--fg) hover:border-(--accent)/60"
          >
            {copied ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row">
        <a
          href={deepLinkUrl}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-(--accent) px-4 py-2.5 text-xs font-semibold text-[#111524] transition-opacity hover:opacity-90"
        >
          <ExternalLink className="size-3.5" />
          Open Thread EI &amp; Activate
        </a>

        <Link
          href="/portal"
          className="flex items-center justify-center gap-2 rounded-lg border border-(--border) bg-(--bg) px-4 py-2.5 text-xs font-medium text-white hover:border-(--accent)/60"
        >
          Manage in Customer Portal
        </Link>
      </div>

      {data.invoicePdfUrl && (
        <div className="flex items-center justify-center pt-1">
          <a
            href={data.invoicePdfUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-(--accent) hover:underline"
          >
            <Receipt className="size-3.5" />
            View Stripe Invoice &amp; Receipt
          </a>
        </div>
      )}
    </div>
  )
}

export default function CheckoutSuccessPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex items-center justify-center py-20 text-xs text-(--fg-muted)">
          <Loader2 className="mr-2 size-4 animate-spin" />
          Loading order...
        </div>
      }
    >
      <CheckoutSuccessContent />
    </React.Suspense>
  )
}
