import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth/session'
import { forceUnbindDeviceFromPortal } from '@/lib/license/portal'
import { LicenseApiError } from '@/lib/license/service'
import { getClientIp } from '@/lib/rate-limit'

export const runtime = 'nodejs'

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await context.params
  try {
    const res = await forceUnbindDeviceFromPortal({
      userId: user.id,
      licenseId: id,
      ip: getClientIp(request)
    })
    return NextResponse.json({ ok: true, ...res })
  } catch (error) {
    if (error instanceof LicenseApiError) {
      return NextResponse.json(
        { ok: false, code: error.code, error: error.message },
        { status: error.status }
      )
    }
    console.error('Portal force unbind failed:', error)
    return NextResponse.json({ ok: false, error: 'Failed to unbind device' }, { status: 500 })
  }
}
