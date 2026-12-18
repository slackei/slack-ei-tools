import { NextResponse } from 'next/server'
import { z } from 'zod'
import { isValidReleaseCiToken, requireAdminApiUser } from '@/lib/auth/admin'
import {
  deleteAppReleaseAdmin,
  listAppReleasesAdmin,
  upsertAppReleaseAdmin
} from '@/lib/license/admin'

export const runtime = 'nodejs'

const releaseSchema = z.object({
  version: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^v?\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/, 'Version must follow SemVer (e.g. 1.2.0)'),
  publishedAt: z.string().datetime().optional(),
  minRequiredEdition: z.enum(['free', 'basic', 'pro']).optional(),
  releaseNotes: z.string().max(1000).optional()
})

export async function GET() {
  const auth = await requireAdminApiUser()
  if (!auth.ok) return auth.response

  try {
    const releases = await listAppReleasesAdmin()
    return NextResponse.json({ ok: true, releases })
  } catch (error) {
    console.error('Failed to list app_releases:', error)
    return NextResponse.json({ ok: false, error: 'Failed to list releases' }, { status: 500 })
  }
}

/**
 * Registers or updates a Slack EI desktop release version & cutoff date.
 * Accepts either an authenticated Admin browser session OR a CI Bearer token (`ADMIN_RELEASE_CI_TOKEN`).
 */
export async function POST(request: Request) {
  const ciAuthorized = isValidReleaseCiToken(request)
  if (!ciAuthorized) {
    const auth = await requireAdminApiUser()
    if (!auth.ok) return auth.response
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 })
  }

  const parsed = releaseSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || 'Invalid release payload' },
      { status: 400 }
    )
  }

  try {
    const release = await upsertAppReleaseAdmin({
      version: parsed.data.version,
      publishedAt: parsed.data.publishedAt ? new Date(parsed.data.publishedAt) : new Date(),
      minRequiredEdition: parsed.data.minRequiredEdition ?? 'free',
      releaseNotes: parsed.data.releaseNotes ?? null
    })
    return NextResponse.json({ ok: true, release })
  } catch (error) {
    console.error('Failed to upsert app_release:', error)
    return NextResponse.json({ ok: false, error: 'Failed to save release' }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdminApiUser()
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const version = searchParams.get('version')?.trim()
  if (!version) {
    return NextResponse.json({ ok: false, error: 'version query param is required' }, { status: 400 })
  }

  try {
    const res = await deleteAppReleaseAdmin(version)
    return NextResponse.json({ ok: true, deleted: res.deleted })
  } catch (error) {
    console.error('Failed to delete app_release:', error)
    return NextResponse.json({ ok: false, error: 'Failed to delete release' }, { status: 500 })
  }
}
