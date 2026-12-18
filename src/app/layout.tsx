import type { Metadata } from 'next'
import Link from 'next/link'
import { ShieldCheck } from 'lucide-react'
import './globals.css'

export const metadata: Metadata = {
  title: 'Slack EI — Export & Import Plans & License Portal',
  description:
    'Perpetual local-first Slack Export & Import desktop workbench. Purchase Basic or Pro licenses, manage devices, and download invoices.'
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <header className="sticky top-0 z-30 border-b border-(--border) bg-(--bg)/90 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
            <Link href="/pricing" className="flex items-center gap-2.5 font-semibold tracking-tight">
              <span className="flex size-8 items-center justify-center rounded-lg bg-(--accent)/15 text-(--accent) ring-1 ring-(--accent)/30">
                <ShieldCheck className="size-4" />
              </span>
              <span className="text-sm text-(--fg)">Slack EI</span>
              <span className="rounded-full border border-(--border) bg-(--surface) px-2 py-0.5 text-[10px] font-medium text-(--fg-muted)">
                Export &amp; Import
              </span>
            </Link>

            <nav className="flex items-center gap-5 text-xs font-medium text-(--fg-muted)">
              <Link href="/pricing" className="transition-colors hover:text-(--fg)">
                Pricing
              </Link>
              <Link
                href="/portal"
                className="rounded-md border border-(--border) bg-(--surface) px-3 py-1.5 text-(--fg) transition-colors hover:border-(--accent)/50"
              >
                Customer Portal
              </Link>
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-6 py-12">{children}</main>

        <footer className="mt-12 border-t border-(--border) py-8 text-center text-xs text-(--fg-muted)">
          <p>
            Slack EI — Local-First Desktop Export &amp; Import · Perpetual License + 1 Year Free
            Updates · Offline Ed25519 Verification
          </p>
        </footer>
      </body>
    </html>
  )
}
