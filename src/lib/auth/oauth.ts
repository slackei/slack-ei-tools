import { getAppBaseUrl } from '@/lib/stripe'

export type OAuthProvider = 'google' | 'github'

export const OAUTH_STATE_COOKIE = 'slackei_oauth_state'

export function getEnabledOAuthProviders(): { google: boolean; github: boolean } {
  return {
    google: Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()),
    github: Boolean(process.env.GITHUB_CLIENT_ID?.trim() && process.env.GITHUB_CLIENT_SECRET?.trim())
  }
}

export function isSupportedOAuthProvider(value: string): value is OAuthProvider {
  return value === 'google' || value === 'github'
}

function getCallbackUrl(provider: OAuthProvider): string {
  return `${getAppBaseUrl()}/api/auth/oauth/${provider}/callback`
}

export function buildOAuthAuthorizationUrl(provider: OAuthProvider, state: string): string {
  const redirectUri = getCallbackUrl(provider)

  if (provider === 'google') {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim()
    if (!clientId) throw new Error('GOOGLE_CLIENT_ID is not configured')
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
    url.searchParams.set('client_id', clientId)
    url.searchParams.set('redirect_uri', redirectUri)
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('scope', 'openid email profile')
    url.searchParams.set('state', state)
    url.searchParams.set('prompt', 'select_account')
    return url.toString()
  }

  const clientId = process.env.GITHUB_CLIENT_ID?.trim()
  if (!clientId) throw new Error('GITHUB_CLIENT_ID is not configured')
  const url = new URL('https://github.com/login/oauth/authorize')
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('scope', 'read:user user:email')
  url.searchParams.set('state', state)
  return url.toString()
}

export async function exchangeOAuthCodeForVerifiedUser(
  provider: OAuthProvider,
  code: string
): Promise<{ email: string; name?: string | null }> {
  const redirectUri = getCallbackUrl(provider)

  if (provider === 'google') {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim()
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim()
    if (!clientId || !clientSecret) throw new Error('Google OAuth is not configured')

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code'
      })
    })

    const tokenJson = (await tokenRes.json()) as { access_token?: string; error?: string }
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error || 'Failed to exchange Google OAuth code')
    }

    const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` }
    })
    const profile = (await profileRes.json()) as {
      email?: string
      email_verified?: boolean
      name?: string
    }

    if (!profile.email || !profile.email_verified) {
      throw new Error('Google account does not have a verified email address')
    }

    return { email: profile.email, name: profile.name ?? null }
  }

  // GitHub OAuth
  const clientId = process.env.GITHUB_CLIENT_ID?.trim()
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim()
  if (!clientId || !clientSecret) throw new Error('GitHub OAuth is not configured')

  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri
    })
  })

  const tokenJson = (await tokenRes.json()) as { access_token?: string; error?: string }
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(tokenJson.error || 'Failed to exchange GitHub OAuth code')
  }

  const [userRes, emailsRes] = await Promise.all([
    fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        'User-Agent': 'slack-ei-tools'
      }
    }),
    fetch('https://api.github.com/user/emails', {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        'User-Agent': 'slack-ei-tools'
      }
    })
  ])

  const ghUser = (await userRes.json()) as { name?: string | null; login?: string | null }
  const ghEmails = (await emailsRes.json()) as Array<{
    email: string
    primary: boolean
    verified: boolean
  }>

  const primaryVerified = Array.isArray(ghEmails)
    ? ghEmails.find((e) => e.primary && e.verified) || ghEmails.find((e) => e.verified)
    : undefined

  if (!primaryVerified?.email) {
    throw new Error('GitHub account does not have a verified email address')
  }

  return {
    email: primaryVerified.email,
    name: ghUser.name || ghUser.login || null
  }
}
