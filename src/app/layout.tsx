import type { Metadata } from 'next'
import Link from 'next/link'
import { ThemeToggle } from '@/components/theme-toggle'
import './globals.css'

export const metadata: Metadata = {
  title: 'Thread EI — Export & Import Plans & License Portal',
  description:
    'Perpetual local-first Export & Import desktop workbench for Slack. Purchase Basic or Pro licenses, manage devices, and download invoices.'
}

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('thread-ei-theme')||localStorage.getItem('slack-ei-theme');var t=(s==='light'||s==='dark')?s:(window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');document.documentElement.dataset.theme=t;}catch(e){}})();`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased">
        <header className="sticky top-0 z-30 border-b border-(--border) bg-(--bg)/90 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
            <Link href="/pricing" className="flex items-center gap-2.5 font-semibold tracking-tight">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 32 32"
                fill="none"
                aria-hidden="true"
                className="size-8 shrink-0 shadow-xs"
              >
                <defs>
                  <linearGradient
                    id="tei-nav-bg"
                    x1="2"
                    y1="2"
                    x2="30"
                    y2="30"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="#5E3DC2" />
                    <stop offset="100%" stopColor="#28175C" />
                  </linearGradient>
                </defs>
                <rect width="32" height="32" rx="8" fill="url(#tei-nav-bg)" />
                <rect x="5" y="4" width="22" height="4" rx="2" fill="#FFFFFF" />
                <rect x="5" y="24" width="22" height="4" rx="2" fill="#FFFFFF" />
                <rect x="8" y="10" width="16" height="12" rx="2.5" fill="#38BDF8" />
                <path
                  d="M8 17.5L24 13.5"
                  stroke="#331E72"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <path
                  d="M22 12L27 10"
                  stroke="#38BDF8"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </svg>
              <span className="text-sm text-(--fg)">Thread EI</span>
              <span className="rounded-full border border-(--border) bg-(--surface) px-2 py-0.5 text-[10px] font-medium text-(--fg-muted)">
                Export &amp; Import
              </span>
            </Link>

            <nav className="flex items-center gap-4 text-xs font-medium text-(--fg-muted)">
              <Link href="/pricing" className="transition-colors hover:text-(--fg)">
                Pricing
              </Link>
              <Link
                href="/portal"
                className="rounded-md border border-(--border) bg-(--surface) px-3 py-1.5 text-(--fg) transition-colors hover:border-(--accent)/50"
              >
                Customer Portal
              </Link>
              <ThemeToggle />
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-6 py-12">{children}</main>

        <footer className="mt-12 border-t border-(--border) py-8 text-center text-xs text-(--fg-muted)">
          <p>
            Thread EI — Local-First Desktop Export &amp; Import for Slack · Perpetual License + 1
            Year Free Updates
          </p>
        </footer>
      </body>
    </html>
  )
}
