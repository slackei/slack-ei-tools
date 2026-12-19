import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/session'
import { issueOfflineTokenFromPortal } from '@/lib/license/portal'
import { LicenseApiError } from '@/lib/license/service'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'

export const runtime = 'nodejs'

const offlineTokenSchema = z.object({
  machineId: z
    .string()
    .trim()
    .min(16, 'Please paste the full 64-character Device Fingerprint from Thread EI')
    .max(128)
    .regex(/^[a-fA-F0-9_-]+$/, 'Device Fingerprint must contain only valid hex/alphanumeric characters'),
  appVersion: z.string().trim().min(1, 'Please choose or enter your Thread EI version').max(32),
  deviceLabel: z.string().max(80).optional()
})

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }

  const ip = getClientIp(request)
  const limit = checkRateLimit(`offline-token:${user.id}`, 10, 60_000)
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many offline certificate requests. Please wait a minute.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 })
  }

  const parsed = offlineTokenSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || 'Invalid offline certificate parameters' },
      { status: 400 }
    )
  }

  const { id } = await context.params
  try {
    const result = await issueOfflineTokenFromPortal({
      userId: user.id,
      licenseId: id,
      machineId: parsed.data.machineId,
      appVersion: parsed.data.appVersion,
      deviceLabel: parsed.data.deviceLabel,
      ip
    })
    return NextResponse.json({ ok: true, ...result })
  } catch (error) {
    if (error instanceof LicenseApiError) {
      return NextResponse.json(
        { ok: false, code: error.code, error: error.message },
        { status: error.status }
      )
    }
    console.error('Failed to issue offline certificate:', error)
    return NextResponse.json(
      { ok: false, error: 'Unable to issue offline certificate' },
      { status: 500 }
    )
  }
}
