import { NextResponse } from 'next/server'
import { z } from 'zod'
import { deactivateOnlineLicense } from '@/lib/license/service'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'

export const runtime = 'nodejs'

const deactivateSchema = z.object({
  licenseId: z.string().min(6).max(128),
  machineId: z.string().min(16).max(128)
})

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const limit = checkRateLimit(`deactivate:${ip}`, 20, 60_000)
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 })
  }

  const parsed = deactivateSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || 'Invalid deactivation payload' },
      { status: 400 }
    )
  }

  try {
    const result = await deactivateOnlineLicense({
      licenseId: parsed.data.licenseId,
      machineId: parsed.data.machineId,
      ip
    })
    return NextResponse.json({ ok: true, released: result.released })
  } catch (error) {
    console.error('Unexpected error during license deactivation:', error)
    return NextResponse.json(
      { ok: false, error: 'Internal license server error' },
      { status: 500 }
    )
  }
}
