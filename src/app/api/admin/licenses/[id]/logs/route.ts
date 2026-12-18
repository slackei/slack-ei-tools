import { NextResponse } from 'next/server'
import { requireAdminApiUser } from '@/lib/auth/admin'
import { getLicenseAuditLogsByAdmin } from '@/lib/license/admin'

export const runtime = 'nodejs'

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApiUser()
  if (!auth.ok) return auth.response

  const { id } = await context.params
  try {
    const logs = await getLicenseAuditLogsByAdmin(id)
    return NextResponse.json({ ok: true, logs })
  } catch (error) {
    console.error('Failed to fetch license audit logs:', error)
    return NextResponse.json({ ok: false, error: 'Failed to load audit logs' }, { status: 500 })
  }
}
