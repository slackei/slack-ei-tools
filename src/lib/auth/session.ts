import crypto from 'crypto'
import { and, desc, eq, gt, isNull } from 'drizzle-orm'
import { cookies } from 'next/headers'
import {
  authSessionsTable,
  authTokensTable,
  getDb,
  usersTable,
  type UserRecord,
  type UserRole
} from '@/db'
import { sendLoginOtpEmail } from '@/lib/email'
import { getAppBaseUrl } from '@/lib/stripe'

export const SESSION_COOKIE_NAME = 'slackei_session'
const OTP_TTL_MS = 15 * 60 * 1000
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
const MAX_OTP_ATTEMPTS = 5

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex')
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex')
  const bufB = Buffer.from(b, 'hex')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

function isAdminEmail(email: string): boolean {
  const list = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  return list.includes(email.toLowerCase())
}

export async function setSessionCookie(rawToken: string, expiresAt: Date): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt
  })
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0
  })
}

export async function createSessionForUser(
  userId: string,
  meta?: { ip?: string; userAgent?: string }
): Promise<{ rawToken: string; expiresAt: Date }> {
  const db = getDb()
  const rawToken = crypto.randomBytes(32).toString('base64url')
  const tokenHash = sha256(rawToken)
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS)

  await db.insert(authSessionsTable).values({
    userId,
    tokenHash,
    expiresAt,
    ip: meta?.ip ?? null,
    userAgent: meta?.userAgent?.slice(0, 256) ?? null
  })

  await setSessionCookie(rawToken, expiresAt)
  return { rawToken, expiresAt }
}

/**
 * Upserts a user by verified lowercase email (automatically merging with accounts
 * auto-provisioned by Stripe Checkout) and creates an authenticated session cookie.
 */
export async function signInUserByVerifiedEmail(params: {
  email: string
  name?: string | null
  ip?: string
  userAgent?: string
}): Promise<UserRecord> {
  const db = getDb()
  const email = normalizeEmail(params.email)
  const desiredRole: UserRole = isAdminEmail(email) ? 'admin' : 'customer'

  let [user] = await db.select().from(usersTable).where(eq(usersTable.email, email)).limit(1)

  if (!user) {
    ;[user] = await db
      .insert(usersTable)
      .values({
        email,
        name: params.name?.trim() || null,
        role: desiredRole
      })
      .returning()
  } else if (
    (desiredRole === 'admin' && user.role !== 'admin') ||
    (!user.name && params.name?.trim())
  ) {
    ;[user] = await db
      .update(usersTable)
      .set({
        role: desiredRole === 'admin' ? 'admin' : user.role,
        name: user.name ?? (params.name?.trim() || null)
      })
      .where(eq(usersTable.id, user.id))
      .returning()
  }

  await createSessionForUser(user.id, {
    ip: params.ip,
    userAgent: params.userAgent
  })

  return user
}

/**
 * Generates a 6-digit OTP + one-click Magic Link and emails it to the user.
 */
export async function requestEmailOtp(rawEmail: string): Promise<{ ok: true }> {
  const db = getDb()
  const email = normalizeEmail(rawEmail)
  const otpCode = String(crypto.randomInt(100_000, 1_000_000))
  const magicToken = crypto.randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + OTP_TTL_MS)

  await db.insert(authTokensTable).values({
    email,
    codeHash: sha256(`${email}:${otpCode}`),
    magicTokenHash: sha256(magicToken),
    attempts: 0,
    expiresAt
  })

  const magicLinkUrl = `${getAppBaseUrl()}/api/auth/magic?token=${encodeURIComponent(magicToken)}`
  await sendLoginOtpEmail({ to: email, otpCode, magicLinkUrl })
  return { ok: true }
}

export async function verifyEmailOtp(params: {
  email: string
  code: string
  ip?: string
  userAgent?: string
}): Promise<{ ok: true; user: UserRecord } | { ok: false; error: string }> {
  const db = getDb()
  const email = normalizeEmail(params.email)
  const cleanCode = params.code.replace(/\s+/g, '')
  const now = new Date()

  const [tokenRow] = await db
    .select()
    .from(authTokensTable)
    .where(
      and(
        eq(authTokensTable.email, email),
        isNull(authTokensTable.usedAt),
        gt(authTokensTable.expiresAt, now)
      )
    )
    .orderBy(desc(authTokensTable.createdAt))
    .limit(1)

  if (!tokenRow) {
    return { ok: false, error: 'Verification code expired or not found. Please request a new code.' }
  }

  if (tokenRow.attempts >= MAX_OTP_ATTEMPTS) {
    return { ok: false, error: 'Too many invalid attempts. Please request a new verification code.' }
  }

  const candidateHash = sha256(`${email}:${cleanCode}`)
  if (!timingSafeHexEqual(candidateHash, tokenRow.codeHash)) {
    await db
      .update(authTokensTable)
      .set({ attempts: tokenRow.attempts + 1 })
      .where(eq(authTokensTable.id, tokenRow.id))
    return { ok: false, error: 'Incorrect verification code. Please check and try again.' }
  }

  await db.update(authTokensTable).set({ usedAt: now }).where(eq(authTokensTable.id, tokenRow.id))

  const user = await signInUserByVerifiedEmail({
    email,
    ip: params.ip,
    userAgent: params.userAgent
  })
  return { ok: true, user }
}

export async function verifyMagicLinkToken(params: {
  token: string
  ip?: string
  userAgent?: string
}): Promise<{ ok: true; user: UserRecord } | { ok: false; error: string }> {
  const db = getDb()
  const now = new Date()
  const tokenHash = sha256(params.token.trim())

  const [tokenRow] = await db
    .select()
    .from(authTokensTable)
    .where(
      and(
        eq(authTokensTable.magicTokenHash, tokenHash),
        isNull(authTokensTable.usedAt),
        gt(authTokensTable.expiresAt, now)
      )
    )
    .limit(1)

  if (!tokenRow) {
    return { ok: false, error: 'This magic link has expired or was already used.' }
  }

  await db.update(authTokensTable).set({ usedAt: now }).where(eq(authTokensTable.id, tokenRow.id))

  const user = await signInUserByVerifiedEmail({
    email: tokenRow.email,
    ip: params.ip,
    userAgent: params.userAgent
  })
  return { ok: true, user }
}

export async function getCurrentUser(): Promise<UserRecord | null> {
  const cookieStore = await cookies()
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value
  if (!rawToken) return null

  const db = getDb()
  const tokenHash = sha256(rawToken)
  const now = new Date()

  const rows = await db
    .select({
      user: usersTable
    })
    .from(authSessionsTable)
    .innerJoin(usersTable, eq(authSessionsTable.userId, usersTable.id))
    .where(and(eq(authSessionsTable.tokenHash, tokenHash), gt(authSessionsTable.expiresAt, now)))
    .limit(1)

  return rows[0]?.user ?? null
}

export async function destroyCurrentSession(): Promise<void> {
  const cookieStore = await cookies()
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value
  if (rawToken) {
    const db = getDb()
    await db.delete(authSessionsTable).where(eq(authSessionsTable.tokenHash, sha256(rawToken)))
  }
  await clearSessionCookie()
}
