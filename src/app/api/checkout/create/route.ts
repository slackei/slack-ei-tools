import { NextResponse } from 'next/server'
import { z } from 'zod'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'
import { createNewLicenseCheckoutSession } from '@/lib/stripe'

const createCheckoutSchema = z.object({
  edition: z.enum(['basic', 'pro']),
  customerEmail: z.string().email().optional(),
  mid: z.string().max(64).optional(),
  appVersion: z.string().max(32).optional(),
  source: z.string().max(64).optional()
})

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const limit = checkRateLimit(`checkout:${ip}`, 15, 60_000)
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many checkout attempts. Please try again shortly.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 })
  }

  const parsed = createCheckoutSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || 'Invalid checkout parameters' },
      { status: 400 }
    )
  }

  try {
    const session = await createNewLicenseCheckoutSession({
      edition: parsed.data.edition,
      customerEmail: parsed.data.customerEmail,
      machineIdShort: parsed.data.mid,
      appVersion: parsed.data.appVersion,
      source: parsed.data.source
    })

    if (!session.url) {
      return NextResponse.json(
        { ok: false, error: 'Stripe did not return a checkout redirect URL' },
        { status: 502 }
      )
    }

    return NextResponse.json({ ok: true, url: session.url, sessionId: session.id })
  } catch (error) {
    console.error('Failed to create Stripe Checkout session:', error)
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to start Stripe Checkout'
      },
      { status: 500 }
    )
  }
}
