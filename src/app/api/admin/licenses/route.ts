import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdminApiUser } from '@/lib/auth/admin'
import { issueManualLicenseByAdmin, searchAdminLicenses } from '@/lib/license/admin'

export const runtime = 'nodejs'

const issueSchema = z.object({
  customerEmail: z.string().email('Please enter a valid customer email'),
  customerName: z.string().max(100).optional(),
  edition: z.enum(['basic', 'pro']),
  updatesDays: z.number().int().min(1).max(3650).default(365),
  notes: z.string().max(500).optional(),
  sendEmail: z.boolean().default(true)
})

export async function GET(request: Request) {
  const auth = await requireAdminApiUser()
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(request.url)
  const q = searchParams.get('q') || ''

  try {
    const licenses = await searchAdminLicenses(q)
    return NextResponse.json({ ok: true, licenses })
  } catch (error) {
    console.error('Admin license search failed:', error)
    return NextResponse.json({ ok: false, error: 'Search failed' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const auth = await requireAdminApiUser()
  if (!auth.ok) return auth.response

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 })
  }

  const parsed = issueSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || 'Invalid license parameters' },
      { status: 400 }
    )
  }

  try {
    const created = await issueManualLicenseByAdmin({
      adminEmail: auth.user.email,
      ...parsed.data
    })
    return NextResponse.json({ ok: true, ...created })
  } catch (error) {
    console.error('Manual license issuance failed:', error)
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : 'Failed to issue license' },
      { status: 500 }
    )
  }
}
