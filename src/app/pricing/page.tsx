'use client'

import * as React from 'react'
import { useSearchParams } from 'next/navigation'
import { Check, Crown, Loader2, ShieldCheck, Sparkles } from 'lucide-react'

const BASIC_PRICE = process.env.NEXT_PUBLIC_PRICE_BASIC_DISPLAY || '$29'
const PRO_PRICE = process.env.NEXT_PUBLIC_PRICE_PRO_DISPLAY || '$79'

interface PlanCard {
  id: 'free' | 'basic' | 'pro'
  name: string
  price: string
  cadence: string
  tagline: string
  features: string[]
  cta?: string
}

const PLANS: PlanCard[] = [
  {
    id: 'free',
    name: 'Free',
    price: '$0',
    cadence: 'Forever free',
    tagline: 'Try local Slack archiving with full offline browsing',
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
    price: BASIC_PRICE,
    cadence: 'One-time · Perpetual + 1Y updates',
    tagline: 'Complete local backup for all channels & DMs',
    cta: 'Buy Basic',
    features: [
      'Unlimited Slack workspaces',
      'Unlimited Public & Private channel exports',
      '1:1 Direct Messages & Group DMs export',
      '1 active device seat + self-service unbind',
      'Offline Ed25519 certificate (works air-gapped)'
    ]
  },
  {
    id: 'pro',
    name: 'Pro',
    price: PRO_PRICE,
    cadence: 'One-time · Perpetual + 1Y updates',
    tagline: 'Full Export + Cross-Workspace Message Import',
    cta: 'Buy Pro',
    features: [
      'Everything in Basic included',
      'Import messages & threads to target workspace',
      'Original sender impersonation & mention rewriting',
      '2-stage attachment upload & idempotent ledger',
      'Fail-fast diagnostic JSON & transient retries'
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
        <div className="inline-flex items-center gap-1.5 rounded-full border border-(--accent)/30 bg-(--accent)/10 px-3 py-1 text-xs font-medium text-(--accent)">
          <ShieldCheck className="size-3.5" />
          One-time payment · No forced subscriptions · Verified offline
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Own Your Slack Archive &amp; Migration
        </h1>
        <p className="text-sm leading-relaxed text-(--fg-muted)">
          Instant license delivery via Stripe Checkout. Keep your activated version forever with 1
          year of free updates included—and unlock Slack EI in one click right after payment.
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

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {PLANS.map((plan) => {
          const isHighlighted = highlighted ? highlighted === plan.id : plan.id === 'pro'
          return (
            <div
              key={plan.id}
              className={`flex flex-col rounded-2xl border p-6 transition-colors ${
                isHighlighted
                  ? 'border-(--accent)/70 bg-(--surface-elevated) shadow-lg shadow-black/25'
                  : 'border-(--border) bg-(--surface)'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
                  {plan.id === 'pro' && <Crown className="size-4 text-(--accent-cyan)" />}
                  {plan.id === 'basic' && <Sparkles className="size-4 text-(--accent)" />}
                  {plan.name}
                </span>
                {plan.id === 'pro' && (
                  <span className="rounded-full bg-(--accent)/15 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-(--accent-cyan) uppercase">
                    Most Popular
                  </span>
                )}
              </div>

              <div className="mt-4 flex items-baseline gap-2">
                <span className="text-3xl font-bold text-white">{plan.price}</span>
              </div>
              <div className="mt-1 text-xs text-(--fg-muted)">{plan.cadence}</div>
              <p className="mt-3 text-xs text-(--fg-muted)">{plan.tagline}</p>

              <ul className="mt-6 flex-1 space-y-2.5 text-xs text-(--fg)">
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-(--accent)" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-6">
                {plan.id === 'free' ? (
                  <div className="rounded-lg border border-(--border) bg-(--bg)/50 py-2.5 text-center text-xs font-medium text-(--fg-muted)">
                    Included in Desktop App
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={loadingPlan !== null}
                    onClick={() => void handleCheckout(plan.id as 'basic' | 'pro')}
                    className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold transition-opacity disabled:opacity-60 ${
                      isHighlighted
                        ? 'bg-(--accent) text-[#111524] hover:opacity-90'
                        : 'border border-(--border) bg-(--bg) text-white hover:border-(--accent)/60'
                    }`}
                  >
                    {loadingPlan === plan.id && <Loader2 className="size-3.5 animate-spin" />}
                    {loadingPlan === plan.id ? 'Redirecting to Stripe...' : plan.cta}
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
