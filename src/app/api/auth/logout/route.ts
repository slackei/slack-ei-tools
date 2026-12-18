import { NextResponse } from 'next/server'
import { destroyCurrentSession } from '@/lib/auth/session'

export const runtime = 'nodejs'

export async function POST() {
  try {
    await destroyCurrentSession()
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('Logout error:', error)
    return NextResponse.json({ ok: false, error: 'Failed to sign out' }, { status: 500 })
  }
}
