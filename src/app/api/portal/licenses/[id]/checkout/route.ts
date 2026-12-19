import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getDb, licensesTable } from '@/db'
import { getCurrentUser } from '@/lib/auth/session'
import { createLicenseActionCheckoutSession } from '@/lib/stripe'

export const runtime = 'nodejs'

const actionSchema = z.object({
  action: z.enum(['upgrade_pro', 'renew_updates'])
})

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 })
  }

  const parsed = actionSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Invalid checkout action' }, { status: 400 })
  }

  const { id } = await context.params
  const db = getDb()
  const [license] = await db
    .select()
    .from(licensesTable)
    .where(and(eq(licensesTable.id, id), eq(licensesTable.userId, user.id)))
    .limit(1)

  if (!license) {
    return NextResponse.json({ ok: false, error: 'License not found' }, { status: 404 })
  }

  if (license.status !== 'active') {
    return NextResponse.json(
      { ok: false, error: `Cannot upgrade or renew a ${license.status} license.` },
      { status: 400 }
    )
  }

  if (parsed.data.action === 'upgrade_pro' && license.edition === 'pro') {
    return NextResponse.json(
      { ok: false, error: 'This license is already on the Pro edition.' },
      { status: 400 }
    )
  }

  if (parsed.data.action === 'upgrade_pro' && license.updatesUntil.getTime() <= Date.now()) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Your Basic updates window has expired. Renew 1-year updates first to unlock the $40 Pro upgrade, or purchase a new Pro license.'
      },
      { status: 400 }
    )
  }

  try {
    const session = await createLicenseActionCheckoutSession({
      action: parsed.data.action,
      licenseId: license.id,
      currentEdition: license.edition,
      userId: user.id,
      customerEmail: user.email,
      stripeCustomerId: user.stripeCustomerId
    })

    if (!session.url) {
      return NextResponse.json(
        { ok: false, error: 'Stripe did not return a checkout redirect URL' },
        { status: 502 }
      )
    }

    return NextResponse.json({ ok: true, url: session.url, sessionId: session.id })
  } catch (error) {
    console.error('Failed to start portal upgrade/renewal checkout:', error)
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to start Stripe Checkout'
      },
      { status: 500 }
    )
  }
}
