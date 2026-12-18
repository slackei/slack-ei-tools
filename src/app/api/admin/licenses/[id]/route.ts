import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdminApiUser } from '@/lib/auth/admin'
import { mutateLicenseByAdmin } from '@/lib/license/admin'
import { LicenseApiError } from '@/lib/license/service'

export const runtime = 'nodejs'

const mutationSchema = z.discriminatedUnion('operation', [
  z.object({
    operation: z.literal('set_status'),
    status: z.enum(['active', 'suspended', 'revoked']),
    reason: z.string().max(250).optional()
  }),
  z.object({
    operation: z.literal('reset_unbinds')
  }),
  z.object({
    operation: z.literal('force_unbind')
  }),
  z.object({
    operation: z.literal('extend_updates'),
    days: z.number().int().min(1).max(3650)
  }),
  z.object({
    operation: z.literal('set_edition'),
    edition: z.enum(['basic', 'pro'])
  })
])

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApiUser()
  if (!auth.ok) return auth.response

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 })
  }

  const parsed = mutationSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || 'Invalid license mutation' },
      { status: 400 }
    )
  }

  const { id } = await context.params
  try {
    await mutateLicenseByAdmin({
      adminEmail: auth.user.email,
      licenseId: id,
      mutation: parsed.data
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    if (error instanceof LicenseApiError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status })
    }
    console.error('Admin license mutation failed:', error)
    return NextResponse.json({ ok: false, error: 'Failed to update license' }, { status: 500 })
  }
}
