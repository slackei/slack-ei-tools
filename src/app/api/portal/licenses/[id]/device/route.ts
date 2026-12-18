import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/session'
import { updateBoundDeviceLabel } from '@/lib/license/portal'
import { LicenseApiError } from '@/lib/license/service'

export const runtime = 'nodejs'

const deviceLabelSchema = z.object({
  deviceLabel: z.string().max(80)
})

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 })
  }

  const parsed = deviceLabelSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || 'Invalid device label' },
      { status: 400 }
    )
  }

  const { id } = await context.params
  try {
    await updateBoundDeviceLabel({
      userId: user.id,
      licenseId: id,
      deviceLabel: parsed.data.deviceLabel
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    if (error instanceof LicenseApiError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status })
    }
    console.error('Failed to update device label:', error)
    return NextResponse.json({ ok: false, error: 'Failed to update device label' }, { status: 500 })
  }
}
