import { NextResponse } from 'next/server'
import { verifyMagicLinkToken } from '@/lib/auth/session'
import { getClientIp } from '@/lib/rate-limit'
import { getAppBaseUrl } from '@/lib/stripe'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const token = searchParams.get('token')?.trim()
  const baseUrl = getAppBaseUrl()

  if (!token) {
    return NextResponse.redirect(`${baseUrl}/portal/login?error=missing_token`)
  }

  try {
    const res = await verifyMagicLinkToken({
      token,
      ip: getClientIp(request),
      userAgent: request.headers.get('user-agent') || undefined
    })

    if (!res.ok) {
      return NextResponse.redirect(
        `${baseUrl}/portal/login?error=${encodeURIComponent(res.error)}`
      )
    }

    return NextResponse.redirect(`${baseUrl}/portal`)
  } catch (error) {
    console.error('Magic link sign-in failed:', error)
    return NextResponse.redirect(`${baseUrl}/portal/login?error=signin_failed`)
  }
}
