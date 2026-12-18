'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { KeyRound, Loader2, LogOut, Receipt, Wrench } from 'lucide-react'

export function PortalHeader({
  email,
  role
}: {
  email: string
  role: string
}) {
  const pathname = usePathname()
  const router = useRouter()
  const [signingOut, setSigningOut] = React.useState(false)

  const handleLogout = async () => {
    setSigningOut(true)
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
      router.push('/portal/login')
      router.refresh()
    } finally {
      setSigningOut(false)
    }
  }

  const isLicenses = pathname === '/portal'
  const isBilling = pathname.startsWith('/portal/billing')

  return (
    <div className="mb-8 flex flex-col justify-between gap-4 border-b border-(--border) pb-5 sm:flex-row sm:items-center">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-white">Customer Portal</h1>
        <p className="text-xs text-(--fg-muted)">
          Signed in as <strong className="font-medium text-(--fg)">{email}</strong>
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-(--border) bg-(--surface) p-1 text-xs">
          <Link
            href="/portal"
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
              isLicenses ? 'bg-(--accent) text-[#111524]' : 'text-(--fg-muted) hover:text-white'
            }`}
          >
            <KeyRound className="size-3.5" />
            My Licenses
          </Link>
          <Link
            href="/portal/billing"
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
              isBilling ? 'bg-(--accent) text-[#111524]' : 'text-(--fg-muted) hover:text-white'
            }`}
          >
            <Receipt className="size-3.5" />
            Orders &amp; Invoices
          </Link>
        </div>

        {role === 'admin' && (
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
          >
            <Wrench className="size-3.5" />
            Admin
          </Link>
        )}

        <button
          type="button"
          disabled={signingOut}
          onClick={() => void handleLogout()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-xs font-medium text-(--fg-muted) transition-colors hover:border-rose-400/40 hover:text-white disabled:opacity-50"
        >
          {signingOut ? <Loader2 className="size-3.5 animate-spin" /> : <LogOut className="size-3.5" />}
          Sign Out
        </button>
      </div>
    </div>
  )
}
