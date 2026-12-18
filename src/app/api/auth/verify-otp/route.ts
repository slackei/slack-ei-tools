import { NextResponse } from 'next/server'
import { z } from 'zod'
import { verifyEmailOtp } from '@/lib/auth/session'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'

export const runtime = 'nodejs'

const verifySchema = z.object({
  email: z.string().email(),
  code: z.string().min(6).max(12)
})

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const limit = checkRateLimit(`verify-otp:${ip}`, 15, 60_000)
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many verification attempts. Please try again shortly.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 })
  }

  const parsed = verifySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Please provide both your email and the 6-digit code.' },
      { status: 400 }
    )
  }

  try {
    const res = await verifyEmailOtp({
      email: parsed.data.email,
      code: parsed.data.code,
      ip,
      userAgent: request.headers.get('user-agent') || undefined
    })

    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.error }, { status: 401 })
    }

    return NextResponse.json({
      ok: true,
      user: {
        id: res.user.id,
        email: res.user.email,
        role: res.user.role
      }
    })
  } catch (error) {
    console.error('OTP verification failed:', error)
    return NextResponse.json({ ok: false, error: 'Verification failed' }, { status: 500 })
  }
}
