import { NextResponse } from 'next/server'
import { z } from 'zod'
import { normalizeEmail, requestEmailOtp } from '@/lib/auth/session'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'

export const runtime = 'nodejs'

const requestOtpSchema = z.object({
  email: z.string().email('Please enter a valid email address')
})

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const ipLimit = checkRateLimit(`otp:ip:${ip}`, 10, 60_000)
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many login requests. Please wait a minute and try again.' },
      { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSec) } }
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 })
  }

  const parsed = requestOtpSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || 'Invalid email address' },
      { status: 400 }
    )
  }

  const email = normalizeEmail(parsed.data.email)
  const emailLimit = checkRateLimit(`otp:email:${email}`, 4, 60_000)
  if (!emailLimit.allowed) {
    return NextResponse.json(
      { ok: false, error: 'A login code was just sent. Please check your inbox or wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(emailLimit.retryAfterSec) } }
    )
  }

  try {
    await requestEmailOtp(email)
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('Failed to send OTP login email:', error)
    return NextResponse.json(
      { ok: false, error: 'Unable to send login email. Please try again.' },
      { status: 500 }
    )
  }
}
