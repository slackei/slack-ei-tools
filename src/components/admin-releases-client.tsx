'use client'

import * as React from 'react'
import { Loader2, Plus, Tag, Terminal, Trash2 } from 'lucide-react'

interface ReleaseItem {
  version: string
  publishedAt: string
  minRequiredEdition: string | null
  releaseNotes: string | null
}

export function AdminReleasesClient({ initialReleases }: { initialReleases: ReleaseItem[] }) {
  const [releases, setReleases] = React.useState<ReleaseItem[]>(initialReleases)
  const [version, setVersion] = React.useState('')
  const [publishedDate, setPublishedDate] = React.useState(new Date().toISOString().slice(0, 10))
  const [notes, setNotes] = React.useState('')
  const [saving, setSaving] = React.useState(false)
  const [deletingVersion, setDeletingVersion] = React.useState<string | null>(null)
  const [errorMsg, setErrorMsg] = React.useState('')

  const refresh = async () => {
    const res = await fetch('/api/admin/releases', { cache: 'no-store' })
    const json = (await res.json()) as { ok: boolean; releases?: ReleaseItem[] }
    if (res.ok && json.ok && json.releases) {
      setReleases(json.releases)
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setErrorMsg('')
    try {
      const publishedIso = new Date(`${publishedDate}T00:00:00.000Z`).toISOString()
      const res = await fetch('/api/admin/releases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version: version.trim(),
          publishedAt: publishedIso,
          minRequiredEdition: 'free',
          releaseNotes: notes.trim() || undefined
        })
      })
      const json = (await res.json()) as { ok: boolean; error?: string }
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Failed to save release')
        return
      }
      setVersion('')
      setNotes('')
      await refresh()
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (ver: string) => {
    setDeletingVersion(ver)
    try {
      await fetch(`/api/admin/releases?version=${encodeURIComponent(ver)}`, { method: 'DELETE' })
      await refresh()
    } finally {
      setDeletingVersion(null)
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Register New Release Form + CI Snippet */}
      <div className="space-y-5 lg:col-span-5">
        <div className="rounded-2xl border border-(--border) bg-(--surface) p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Plus className="size-4 text-(--accent)" />
            Register Desktop Release Cutoff
          </h2>
          <p className="mt-1 text-xs text-(--fg-muted)">
            Used to check whether a client&apos;s <code className="text-(--fg)">appVersion</code>{' '}
            was published within the customer&apos;s 1-year free updates window.
          </p>

          {errorMsg && (
            <div className="mt-3 rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSave} className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-(--fg)">Version (SemVer)</label>
                <input
                  type="text"
                  required
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder="1.1.0"
                  className="w-full rounded-lg border border-(--border) bg-(--bg) px-3 py-2 font-mono text-xs text-white focus:border-(--accent) focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-(--fg)">Published Date (UTC)</label>
                <input
                  type="date"
                  required
                  value={publishedDate}
                  onChange={(e) => setPublishedDate(e.target.value)}
                  className="w-full rounded-lg border border-(--border) bg-(--bg) px-3 py-2 text-xs text-white focus:border-(--accent) focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-(--fg)">Release Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Cross-workspace import improvements"
                className="w-full rounded-lg border border-(--border) bg-(--bg) px-3 py-2 text-xs text-white focus:border-(--accent) focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-(--accent) py-2 text-xs font-semibold text-[#111524] disabled:opacity-60"
            >
              {saving && <Loader2 className="size-3.5 animate-spin" />}
              Save Release
            </button>
          </form>
        </div>

        <div className="rounded-2xl border border-(--border) bg-(--surface) p-5">
          <h3 className="flex items-center gap-2 text-xs font-semibold text-white">
            <Terminal className="size-3.5 text-(--accent-cyan)" />
            GitHub Actions CI Auto-Registration
          </h3>
          <p className="mt-1 text-[11px] text-(--fg-muted)">
            Set <code className="text-(--fg)">ADMIN_RELEASE_CI_TOKEN</code> in your server env and
            call this endpoint automatically on release tags:
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg border border-(--border) bg-(--bg) p-3 font-mono text-[10px] leading-relaxed text-(--fg)">{`curl -X POST https://threadei.com/api/admin/releases \\
  -H "Authorization: Bearer $ADMIN_RELEASE_CI_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"version":"1.1.0","releaseNotes":"Release v1.1.0"}'`}</pre>
        </div>
      </div>

      {/* Releases List */}
      <div className="overflow-hidden rounded-2xl border border-(--border) bg-(--surface) lg:col-span-7">
        <div className="border-b border-(--border) px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Tag className="size-4 text-(--accent)" />
            Registered Desktop Releases ({releases.length})
          </h2>
        </div>

        {releases.length === 0 ? (
          <div className="py-12 text-center text-xs text-(--fg-muted)">
            No releases registered yet. Run <code className="text-(--fg)">npm run db:seed</code> or
            add v1.0.0 on the left.
          </div>
        ) : (
          <div className="divide-y divide-(--border)">
            {releases.map((rel) => (
              <div
                key={rel.version}
                className="flex items-center justify-between gap-4 px-5 py-3.5 text-xs hover:bg-(--bg)/30"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-white">v{rel.version}</span>
                    <span className="rounded bg-(--bg) px-2 py-0.5 text-[10px] text-(--fg-muted)">
                      Published {rel.publishedAt.slice(0, 10)}
                    </span>
                  </div>
                  {rel.releaseNotes && (
                    <p className="text-[11px] text-(--fg-muted)">{rel.releaseNotes}</p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={deletingVersion === rel.version}
                  onClick={() => void handleDelete(rel.version)}
                  title="Delete release"
                  className="cursor-pointer rounded-md border border-(--border) p-1.5 text-(--fg-muted) hover:border-rose-400/40 hover:text-rose-300 disabled:opacity-50"
                >
                  {deletingVersion === rel.version ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="size-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
