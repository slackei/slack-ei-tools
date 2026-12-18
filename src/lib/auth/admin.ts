import crypto from 'crypto'
import { redirect } from 'next/navigation'
import { NextResponse } from 'next/server'
import type { UserRecord } from '@/db'
import { getCurrentUser } from './session'

function getAdminWhitelist(): string[] {
  return (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
}

export function isAuthorizedAdmin(user: UserRecord | null): user is UserRecord {
  if (!user) return false
  if (user.role !== 'admin') return false
  const whitelist = getAdminWhitelist()
  // Defense-in-depth: if ADMIN_EMAILS is set, require email membership as well
  if (whitelist.length > 0 && !whitelist.includes(user.email.toLowerCase())) {
    return false
  }
  return true
}

/**
 * Server Component guard for /admin/* pages.
 */
export async function requireAdminPageUser(): Promise<UserRecord> {
  const user = await getCurrentUser()
  if (!user) {
    redirect('/portal/login')
  }
  if (!isAuthorizedAdmin(user)) {
    redirect('/portal')
  }
  return user
}

/**
 * API route guard for /api/admin/* endpoints.
 */
export async function requireAdminApiUser(): Promise<
  { ok: true; user: UserRecord } | { ok: false; response: NextResponse }
> {
  const user = await getCurrentUser()
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
    }
  }
  if (!isAuthorizedAdmin(user)) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: 'Forbidden: Admin access required' }, { status: 403 })
    }
  }
  return { ok: true, user }
}

/**
 * Verifies a Bearer token for CI/CD release registration (`POST /api/admin/releases`).
 */
export function isValidReleaseCiToken(request: Request): boolean {
  const expected = process.env.ADMIN_RELEASE_CI_TOKEN?.trim()
  if (!expected || expected.length < 16) return false

  const authHeader = request.headers.get('authorization')?.trim()
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) return false

  const provided = authHeader.slice(7).trim()
  const bufA = Buffer.from(provided, 'utf8')
  const bufB = Buffer.from(expected, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}
