import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth/session'
import { getCustomerPortalSummary } from '@/lib/license/portal'
import { LicenseApiError } from '@/lib/license/service'

export const runtime = 'nodejs'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const summary = await getCustomerPortalSummary(user.id)
    return NextResponse.json({ ok: true, ...summary })
  } catch (error) {
    if (error instanceof LicenseApiError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status })
    }
    console.error('Failed to load portal summary:', error)
    return NextResponse.json({ ok: false, error: 'Unable to load portal data' }, { status: 500 })
  }
}
