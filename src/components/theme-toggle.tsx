'use client'

import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'

type Theme = 'light' | 'dark'

const STORAGE_KEY = 'thread-ei-theme'

function resolveCurrentTheme(): Theme {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.theme
    if (attr === 'light' || attr === 'dark') {
      return attr
    }
  }
  return 'dark'
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('dark')

  useEffect(() => {
    setTheme(resolveCurrentTheme())

    const mediaQuery = window.matchMedia('(prefers-color-scheme: light)')
    const handleSystemChange = (event: MediaQueryListEvent) => {
      try {
        if (!localStorage.getItem(STORAGE_KEY)) {
          const next: Theme = event.matches ? 'light' : 'dark'
          document.documentElement.dataset.theme = next
          setTheme(next)
        }
      } catch {
        // Ignore storage access errors
      }
    }

    mediaQuery.addEventListener('change', handleSystemChange)
    return () => mediaQuery.removeEventListener('change', handleSystemChange)
  }, [])

  const toggleTheme = () => {
    const current = resolveCurrentTheme()
    const next: Theme = current === 'light' ? 'dark' : 'light'
    document.documentElement.dataset.theme = next
    setTheme(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Ignore storage access errors
    }
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
      title={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-(--border) bg-(--surface) px-2.5 py-1.5 text-xs font-medium text-(--fg) transition-colors hover:border-(--accent)/50"
    >
      <span className="theme-show-in-dark items-center gap-1.5">
        <Sun className="size-3.5 text-amber-300" />
        <span>Light</span>
      </span>
      <span className="theme-show-in-light items-center gap-1.5">
        <Moon className="size-3.5 text-(--accent)" />
        <span>Dark</span>
      </span>
    </button>
  )
}
