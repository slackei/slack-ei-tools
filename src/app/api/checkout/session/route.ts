import { NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { getDb, licensesTable, ordersTable, usersTable } from '@/db'
import { fulfillCheckoutSession } from '@/lib/license/service'
import { getStripe } from '@/lib/stripe'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const sessionId = searchParams.get('session_id')?.trim()

  if (!sessionId || !sessionId.startsWith('cs_')) {
    return NextResponse.json({ ok: false, error: 'Missing or invalid session_id' }, { status: 400 })
  }

  try {
    const db = getDb()

    // 1. Check if Webhook already fulfilled this order
    const existing = await db
      .select({
        order: ordersTable,
        license: licensesTable,
        user: usersTable
      })
      .from(ordersTable)
      .innerJoin(usersTable, eq(ordersTable.userId, usersTable.id))
      .innerJoin(licensesTable, eq(ordersTable.licenseId, licensesTable.id))
      .where(eq(ordersTable.stripeCheckoutSessionId, sessionId))
      .limit(1)

    if (existing.length > 0) {
      const row = existing[0]
      return NextResponse.json({
        ok: true,
        status: 'fulfilled',
        orderType: row.order.orderType,
        edition: row.license.edition,
        licenseKey: row.license.licenseKey,
        email: row.user.email,
        updatesUntil: row.license.updatesUntil.toISOString(),
        invoicePdfUrl: row.order.invoicePdfUrl
      })
    }

    // 2. Fallback if user landed on /checkout/success before Stripe Webhook arrived
    const stripe = getStripe()
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ['invoice']
    })

    if (session.payment_status !== 'paid') {
      return NextResponse.json({
        ok: true,
        status: 'pending',
        paymentStatus: session.payment_status
      })
    }

    const fulfilled = await fulfillCheckoutSession(session)
    return NextResponse.json({
      ok: true,
      status: 'fulfilled',
      orderType: fulfilled.orderType,
      edition: fulfilled.edition,
      licenseKey: fulfilled.licenseKey,
      email: fulfilled.email,
      updatesUntil: fulfilled.updatesUntil.toISOString(),
      invoicePdfUrl: fulfilled.invoicePdfUrl
    })
  } catch (error) {
    console.error('Failed to resolve checkout session:', error)
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to retrieve order details'
      },
      { status: 500 }
    )
  }
}
