import { NextResponse } from 'next/server'
import { requireAdminApiUser } from '@/lib/auth/admin'
import { getAdminOverviewStats } from '@/lib/license/admin'

export const runtime = 'nodejs'

export async function GET() {
  const auth = await requireAdminApiUser()
  if (!auth.ok) return auth.response

  try {
    const overview = await getAdminOverviewStats()
    return NextResponse.json({ ok: true, ...overview })
  } catch (error) {
    console.error('Failed to fetch admin overview:', error)
    return NextResponse.json({ ok: false, error: 'Failed to load admin overview' }, { status: 500 })
  }
}
