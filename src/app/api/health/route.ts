import { NextResponse } from 'next/server'

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: 'slack-ei-tools',
    timestamp: new Date().toISOString()
  })
}
