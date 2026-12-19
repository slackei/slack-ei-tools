'use client'

import * as React from 'react'
import { useSearchParams } from 'next/navigation'
import { ArrowRight, Check, Loader2, ShieldCheck, Sparkles } from 'lucide-react'

const BASIC_PRICE = process.env.NEXT_PUBLIC_PRICE_BASIC_DISPLAY || '$39'
const PRO_PRICE = process.env.NEXT_PUBLIC_PRICE_PRO_DISPLAY || '$79'
const RENEW_BASIC_PRICE = process.env.NEXT_PUBLIC_PRICE_RENEW_BASIC_DISPLAY || '$19'
const RENEW_PRO_PRICE = process.env.NEXT_PUBLIC_PRICE_RENEW_PRO_DISPLAY || '$39'

interface PlanCard {
  id: 'free' | 'basic' | 'pro'
  name: string
  badge: string
  price: string
  cadence: string
  renewalNote?: string
  tagline: string
  features: string[]
  cta?: string
}

const PLANS: PlanCard[] = [
  {
    id: 'free',
    name: 'Free',
    badge: 'Evaluation',
    price: '$0',
    cadence: 'Forever free · No login required',
    tagline: 'Try local Slack archiving with full offline browsing and verify your OAuth setup.',
    features: [
      '1 connected Slack workspace',
      'Export up to 3 public channels (unlimited re-syncs)',
      'Monthly JSON shards, threads & attachments',
      'Offline Message Explorer & calendar jump'
    ]
  },
  {
    id: 'basic',
    name: 'Basic',
    badge: 'Most Popular',
    price: BASIC_PRICE,
    cadence: 'Perpetual license · 1st year of updates included',
    renewalNote: `Optional ${RENEW_BASIC_PRICE}/yr maintenance from Year 2 — or keep your current version forever.`,
    tagline: 'Complete local backup for 1 Slack workspace — unlimited channels & DMs.',
    cta: `Buy Basic — ${BASIC_PRICE}`,
    features: [
      '1 connected Slack workspace',
      'Unlimited Public & Private channel exports',
      '1:1 Direct Messages & Group DMs export',
      '1 active device seat + self-service unbind',
      'Offline-ready license activation'
    ]
  },
  {
    id: 'pro',
    name: 'Pro',
    badge: 'Migration Suite',
    price: PRO_PRICE,
    cadence: 'Perpetual license · 1st year of updates included',
    renewalNote: `Optional ${RENEW_PRO_PRICE}/yr maintenance from Year 2 — or keep your current version forever.`,
    tagline: 'Unlimited Slack workspaces + high-fidelity Cross-Workspace Message, Thread & File Import.',
    cta: `Buy Pro — ${PRO_PRICE}`,
    features: [
      'Everything in Basic included',
      'Unlimited Slack workspaces (⌘1–⌘9 rail switching)',
      'Import messages & threads to target workspace',
      'Original sender impersonation & mention rewriting',
      '2-stage attachment upload, idempotent ledger & diagnostics'
    ]
  }
]

function PricingContent() {
  const searchParams = useSearchParams()
  const highlighted = searchParams.get('edition')
  const mid = searchParams.get('mid') || undefined
  const appVersion = searchParams.get('appVersion') || undefined
  const source = searchParams.get('source') || undefined
  const canceled = searchParams.get('canceled') === '1'

  const [loadingPlan, setLoadingPlan] = React.useState<'basic' | 'pro' | null>(null)
  const [errorMsg, setErrorMsg] = React.useState('')

  const handleCheckout = async (edition: 'basic' | 'pro') => {
    setLoadingPlan(edition)
    setErrorMsg('')
    try {
      const res = await fetch('/api/checkout/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ edition, mid, appVersion, source })
      })
      const data = (await res.json()) as { ok: boolean; url?: string; error?: string }
      if (!res.ok || !data.ok || !data.url) {
        setErrorMsg(data.error || 'Unable to launch Stripe Checkout.')
        setLoadingPlan(null)
        return
      }
      window.location.href = data.url
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Network error launching checkout.')
      setLoadingPlan(null)
    }
  }

  return (
    <div className="space-y-10">
      <div className="mx-auto max-w-2xl space-y-3 text-center">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-(--accent)/30 bg-(--accent)/10 px-3 py-1 font-mono text-xs font-semibold text-(--accent)">
          <ShieldCheck className="size-3.5" />
          Perpetual License · Optional Annual Maintenance
        </div>
        <h1 className="text-3xl font-semibold tracking-tight text-(--fg) sm:text-4xl">
          Start Free. Own Your Version Forever.
        </h1>
        <p className="text-sm leading-relaxed text-(--fg-muted) sm:text-base">
          Instant license delivery via Stripe Checkout. Keep your activated version forever with 1
          year of updates included—and unlock Thread EI in one click right after payment.
        </p>
      </div>

      {canceled && (
        <div className="mx-auto max-w-xl rounded-lg border border-amber-400/30 bg-amber-500/10 px-4 py-2.5 text-center text-xs text-amber-200">
          Checkout was canceled—no charge was made. Choose a plan anytime when you&apos;re ready.
        </div>
      )}

      {errorMsg && (
        <div className="mx-auto max-w-xl rounded-lg border border-rose-400/40 bg-rose-500/10 px-4 py-2.5 text-center text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* 3-Column Pricing Cards unified with slack-ei-website */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {PLANS.map((plan) => {
          const isFree = plan.id === 'free'
          const isBasic = plan.id === 'basic'
          const isPro = plan.id === 'pro'
          const isExplicitTarget = highlighted === plan.id

          const cardClass = isBasic
            ? 'relative flex flex-col justify-between overflow-hidden rounded-2xl border-2 border-(--accent)/55 bg-(--surface) p-7 shadow-xl shadow-(--accent)/[0.08]'
            : isPro
              ? `relative flex flex-col justify-between overflow-hidden rounded-2xl bg-(--surface) p-7 shadow-md ${
                  isExplicitTarget
                    ? 'border-2 border-(--accent-cyan)/65 shadow-xl shadow-emerald-500/[0.08]'
                    : 'border border-(--border)'
                }`
              : 'flex flex-col justify-between rounded-2xl border border-(--border) bg-(--surface) p-7 shadow-2xs'

          return (
            <div key={plan.id} className={cardClass}>
              {/* Top subtle gradient wash matching slack-ei-website */}
              {isBasic && (
                <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-(--accent)/[0.08] to-transparent" />
              )}
              {isPro && (
                <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-emerald-500/[0.07] to-transparent" />
              )}

              <div className="relative">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-(--fg)">{plan.name}</h2>

                  {isFree && (
                    <span className="rounded-full border border-(--border) bg-(--surface-elevated) px-2.5 py-0.5 text-[11px] font-medium text-(--fg-muted)">
                      {plan.badge}
                    </span>
                  )}

                  {isBasic && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-(--accent) px-2.5 py-0.5 text-[11px] font-semibold text-[#111524]">
                      {plan.badge}
                    </span>
                  )}

                  {isPro && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-(--accent-cyan)">
                      <Sparkles className="size-3" />
                      {plan.badge}
                    </span>
                  )}
                </div>

                <p className="mt-2 text-xs leading-relaxed text-(--fg-muted) sm:text-sm">
                  {plan.tagline}
                </p>

                <div className="mt-6 flex items-baseline gap-2">
                  <span className="font-mono text-4xl font-bold tracking-tight text-(--fg) tabular-nums">
                    {plan.price}
                  </span>
                  <span className="text-xs text-(--fg-muted)">{plan.cadence}</span>
                </div>

                {plan.renewalNote && (
                  <p className="mt-2 text-[11px] leading-relaxed text-(--fg-muted)">
                    {plan.renewalNote}
                  </p>
                )}

                <div className="my-6 h-px bg-(--border)" />

                <ul className="space-y-3">
                  {plan.features.map((feat) => (
                    <li
                      key={feat}
                      className="flex items-start gap-2.5 text-xs text-(--fg) sm:text-sm"
                    >
                      {isFree ? (
                        <Check className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
                      ) : isBasic ? (
                        <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-(--accent)/15 text-(--accent)">
                          <Check className="size-3" />
                        </span>
                      ) : (
                        <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-(--accent-cyan)">
                          <Check className="size-3" />
                        </span>
                      )}
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="relative mt-8">
                {isFree ? (
                  <div className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-(--border) bg-(--bg) text-sm font-semibold text-(--fg-muted)">
                    Included in Desktop App
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={loadingPlan !== null}
                    onClick={() => void handleCheckout(plan.id as 'basic' | 'pro')}
                    className={`inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-all disabled:opacity-60 ${
                      isBasic
                        ? 'bg-(--accent) text-[#111524] shadow-sm hover:opacity-92'
                        : 'border border-(--accent)/40 bg-(--accent)/10 text-(--accent) hover:bg-(--accent) hover:text-[#111524]'
                    }`}
                  >
                    {loadingPlan === plan.id ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        <span>Redirecting to Stripe...</span>
                      </>
                    ) : (
                      <>
                        <span>{plan.cta}</span>
                        <ArrowRight className="size-4" />
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <div className="mx-auto max-w-2xl rounded-xl border border-(--border) bg-(--surface)/70 p-4 text-center text-xs text-(--fg-muted)">
        Already own <strong className="text-(--fg)">Basic</strong> and want to upgrade to{' '}
        <strong className="text-(--fg)">Pro</strong> by paying only the difference? Sign in to the{' '}
        <a href="/portal" className="font-semibold text-(--accent) hover:underline">
          Customer Portal
        </a>{' '}
        with your purchase email.
      </div>
    </div>
  )
}

export default function PricingPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex items-center justify-center py-20 text-xs text-(--fg-muted)">
          <Loader2 className="mr-2 size-4 animate-spin" />
          Loading plans...
        </div>
      }
    >
      <PricingContent />
    </React.Suspense>
  )
}
