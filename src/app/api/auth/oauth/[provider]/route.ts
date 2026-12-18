import crypto from 'crypto'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import {
  buildOAuthAuthorizationUrl,
  isSupportedOAuthProvider,
  OAUTH_STATE_COOKIE
} from '@/lib/auth/oauth'
import { getAppBaseUrl } from '@/lib/stripe'

export const runtime = 'nodejs'

export async function GET(
  _request: Request,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params
  const baseUrl = getAppBaseUrl()

  if (!isSupportedOAuthProvider(provider)) {
    return NextResponse.redirect(`${baseUrl}/portal/login?error=unsupported_provider`)
  }

  try {
    const state = crypto.randomBytes(24).toString('base64url')
    const cookieStore = await cookies()
    cookieStore.set(OAUTH_STATE_COOKIE, `${provider}:${state}`, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 600
    })

    const authUrl = buildOAuthAuthorizationUrl(provider, state)
    return NextResponse.redirect(authUrl)
  } catch (error) {
    console.error(`Failed to start ${provider} OAuth:`, error)
    return NextResponse.redirect(`${baseUrl}/portal/login?error=oauth_not_configured`)
  }
}
