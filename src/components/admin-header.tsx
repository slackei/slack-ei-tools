'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ArrowLeft, BarChart3, KeyRound, Tag, Wrench } from 'lucide-react'

export function AdminHeader({ email }: { email: string }) {
  const pathname = usePathname()

  const isOverview = pathname === '/admin'
  const isLicenses = pathname.startsWith('/admin/licenses')
  const isReleases = pathname.startsWith('/admin/releases')

  return (
    <div className="mb-8 flex flex-col justify-between gap-4 border-b border-(--border) pb-5 sm:flex-row sm:items-center">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300">
            <Wrench className="size-4" />
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-white">Admin Backoffice</h1>
        </div>
        <p className="text-xs text-(--fg-muted)">
          Operator console · <strong className="font-medium text-(--fg)">{email}</strong>
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-(--border) bg-(--surface) p-1 text-xs">
          <Link
            href="/admin"
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
              isOverview ? 'bg-(--accent) text-[#111524]' : 'text-(--fg-muted) hover:text-white'
            }`}
          >
            <BarChart3 className="size-3.5" />
            Overview
          </Link>
          <Link
            href="/admin/licenses"
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
              isLicenses ? 'bg-(--accent) text-[#111524]' : 'text-(--fg-muted) hover:text-white'
            }`}
          >
            <KeyRound className="size-3.5" />
            Licenses
          </Link>
          <Link
            href="/admin/releases"
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors ${
              isReleases ? 'bg-(--accent) text-[#111524]' : 'text-(--fg-muted) hover:text-white'
            }`}
          >
            <Tag className="size-3.5" />
            Releases
          </Link>
        </div>

        <Link
          href="/portal"
          className="inline-flex items-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-xs font-medium text-(--fg-muted) hover:text-white"
        >
          <ArrowLeft className="size-3.5" />
          Portal
        </Link>
      </div>
    </div>
  )
}
