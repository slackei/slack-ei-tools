import { NextResponse } from 'next/server'
import { z } from 'zod'
import { activateOnlineLicense, LicenseApiError } from '@/lib/license/service'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'

export const runtime = 'nodejs'

const activateSchema = z.object({
  licenseKey: z.string().min(6).max(128),
  machineId: z.string().min(16).max(128),
  appVersion: z.string().max(32).optional(),
  platform: z.string().max(32).optional()
})

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const ipLimit = checkRateLimit(`activate:ip:${ip}`, 20, 60_000)
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many activation attempts. Please wait a minute and retry.' },
      { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSec) } }
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 })
  }

  const parsed = activateSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || 'Invalid activation payload' },
      { status: 400 }
    )
  }

  const keyLimit = checkRateLimit(
    `activate:key:${parsed.data.licenseKey.trim().toUpperCase()}`,
    10,
    60_000
  )
  if (!keyLimit.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Rate limit exceeded for this license key. Please retry shortly.' },
      { status: 429, headers: { 'Retry-After': String(keyLimit.retryAfterSec) } }
    )
  }

  try {
    const { certificate } = await activateOnlineLicense({
      licenseKey: parsed.data.licenseKey,
      machineId: parsed.data.machineId,
      appVersion: parsed.data.appVersion,
      platform: parsed.data.platform,
      ip
    })

    return NextResponse.json({ ok: true, certificate })
  } catch (error) {
    if (error instanceof LicenseApiError) {
      return NextResponse.json(
        { ok: false, code: error.code, error: error.message },
        { status: error.status }
      )
    }

    console.error('Unexpected error during license activation:', error)
    return NextResponse.json(
      { ok: false, error: 'Internal license server error' },
      { status: 500 }
    )
  }
}
