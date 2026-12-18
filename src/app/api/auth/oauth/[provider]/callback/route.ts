import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import {
  exchangeOAuthCodeForVerifiedUser,
  isSupportedOAuthProvider,
  OAUTH_STATE_COOKIE
} from '@/lib/auth/oauth'
import { signInUserByVerifiedEmail } from '@/lib/auth/session'
import { getClientIp } from '@/lib/rate-limit'
import { getAppBaseUrl } from '@/lib/stripe'

export const runtime = 'nodejs'

export async function GET(
  request: Request,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params
  const baseUrl = getAppBaseUrl()

  if (!isSupportedOAuthProvider(provider)) {
    return NextResponse.redirect(`${baseUrl}/portal/login?error=unsupported_provider`)
  }

  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')?.trim()
  const state = searchParams.get('state')?.trim()
  const oauthError = searchParams.get('error')

  const cookieStore = await cookies()
  const storedState = cookieStore.get(OAUTH_STATE_COOKIE)?.value
  cookieStore.set(OAUTH_STATE_COOKIE, '', { path: '/', maxAge: 0 })

  if (oauthError || !code || !state || storedState !== `${provider}:${state}`) {
    return NextResponse.redirect(`${baseUrl}/portal/login?error=oauth_state_invalid`)
  }

  try {
    const profile = await exchangeOAuthCodeForVerifiedUser(provider, code)
    await signInUserByVerifiedEmail({
      email: profile.email,
      name: profile.name,
      ip: getClientIp(request),
      userAgent: request.headers.get('user-agent') || undefined
    })

    return NextResponse.redirect(`${baseUrl}/portal`)
  } catch (error) {
    console.error(`${provider} OAuth callback failed:`, error)
    const msg = error instanceof Error ? error.message : 'OAuth sign-in failed'
    return NextResponse.redirect(`${baseUrl}/portal/login?error=${encodeURIComponent(msg)}`)
  }
}
