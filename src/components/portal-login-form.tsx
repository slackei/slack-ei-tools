'use client'

import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, KeyRound, Loader2, Mail, ShieldCheck } from 'lucide-react'

export function PortalLoginForm({
  enabledProviders
}: {
  enabledProviders: { google: boolean; github: boolean }
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const urlError = searchParams.get('error')

  const [step, setStep] = React.useState<'email' | 'code'>('email')
  const [email, setEmail] = React.useState('')
  const [code, setCode] = React.useState('')
  const [loading, setLoading] = React.useState(false)
  const [errorMsg, setErrorMsg] = React.useState(urlError || '')
  const [infoMsg, setInfoMsg] = React.useState('')

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) return
    setLoading(true)
    setErrorMsg('')
    setInfoMsg('')
    try {
      const res = await fetch('/api/auth/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() })
      })
      const json = (await res.json()) as { ok: boolean; error?: string }
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Unable to send sign-in code.')
        return
      }
      setStep('code')
      setInfoMsg(
        `We sent a 6-digit code and one-click magic link to ${email.trim().toLowerCase()}.`
      )
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Network error')
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!code.trim()) return
    setLoading(true)
    setErrorMsg('')
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), code: code.trim() })
      })
      const json = (await res.json()) as { ok: boolean; error?: string }
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Verification failed.')
        return
      }
      router.push('/portal')
      router.refresh()
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Network error')
    } finally {
      setLoading(false)
    }
  }

  const hasOAuth = enabledProviders.google || enabledProviders.github

  return (
    <div className="mx-auto max-w-md space-y-6 rounded-2xl border border-(--border) bg-(--surface) p-8 shadow-xl shadow-black/25">
      <div className="space-y-2 text-center">
        <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-(--accent)/15 text-(--accent)">
          <ShieldCheck className="size-5" />
        </div>
        <h1 className="text-xl font-bold text-white">Sign in to Customer Portal</h1>
        <p className="text-xs leading-relaxed text-(--fg-muted)">
          Use the email address you entered at Stripe Checkout to view licenses, manage your device
          seat, generate offline tokens, or download invoices.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {infoMsg && (
        <div className="rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
          {infoMsg}
        </div>
      )}

      {step === 'email' ? (
        <form onSubmit={handleRequestOtp} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="portal-email" className="block text-xs font-medium text-(--fg)">
              Work or Purchase Email
            </label>
            <input
              id="portal-email"
              type="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="w-full rounded-lg border border-(--border) bg-(--bg) px-3.5 py-2.5 text-sm text-white placeholder:text-(--fg-muted)/60 focus:border-(--accent) focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-(--accent) py-2.5 text-xs font-semibold text-[#111524] transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
            {loading ? 'Sending Code...' : 'Send 6-Digit Code & Magic Link'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="portal-otp" className="block text-xs font-medium text-(--fg)">
              6-Digit Verification Code
            </label>
            <input
              id="portal-otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              autoFocus
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="123456"
              className="w-full rounded-lg border border-(--border) bg-(--bg) px-3.5 py-2.5 text-center font-mono text-xl font-bold tracking-[0.35em] text-white placeholder:text-(--fg-muted)/40 focus:border-(--accent) focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading || code.length < 6}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-(--accent) py-2.5 text-xs font-semibold text-[#111524] transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
            {loading ? 'Verifying...' : 'Verify & Sign In'}
          </button>

          <div className="flex items-center justify-between pt-1 text-xs text-(--fg-muted)">
            <button
              type="button"
              onClick={() => {
                setStep('email')
                setCode('')
                setErrorMsg('')
                setInfoMsg('')
              }}
              className="inline-flex cursor-pointer items-center gap-1 hover:text-white"
            >
              <ArrowLeft className="size-3.5" />
              Change email
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={(e) => void handleRequestOtp(e)}
              className="cursor-pointer font-medium text-(--accent) hover:underline"
            >
              Resend code
            </button>
          </div>
        </form>
      )}

      {hasOAuth && (
        <>
          <div className="relative flex items-center py-1">
            <div className="flex-1 border-t border-(--border)" />
            <span className="px-3 text-[11px] text-(--fg-muted)">or continue with</span>
            <div className="flex-1 border-t border-(--border)" />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {enabledProviders.google && (
              <a
                href="/api/auth/oauth/google"
                className="flex items-center justify-center gap-2 rounded-lg border border-(--border) bg-(--bg) py-2 text-xs font-medium text-white transition-colors hover:border-(--accent)/60"
              >
                Google
              </a>
            )}
            {enabledProviders.github && (
              <a
                href="/api/auth/oauth/github"
                className="flex items-center justify-center gap-2 rounded-lg border border-(--border) bg-(--bg) py-2 text-xs font-medium text-white transition-colors hover:border-(--accent)/60"
              >
                GitHub
              </a>
            )}
          </div>
        </>
      )}
    </div>
  )
}
