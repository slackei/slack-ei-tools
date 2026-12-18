import { NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { fulfillCheckoutSession, handleRefundOrDispute } from '@/lib/license/service'
import { getStripe } from '@/lib/stripe'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim()
  if (!webhookSecret) {
    console.error('STRIPE_WEBHOOK_SECRET is not configured')
    return NextResponse.json({ ok: false, error: 'Webhook secret not configured' }, { status: 500 })
  }

  const signature = request.headers.get('stripe-signature')
  if (!signature) {
    return NextResponse.json({ ok: false, error: 'Missing stripe-signature header' }, { status: 400 })
  }

  const rawBody = await request.text()
  const stripe = getStripe()

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret)
  } catch (error) {
    console.warn('Stripe webhook signature verification failed:', error)
    return NextResponse.json({ ok: false, error: 'Invalid webhook signature' }, { status: 400 })
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const sessionObj = event.data.object as Stripe.Checkout.Session
        // Retrieve with expanded invoice so hosted_invoice_url is available immediately
        const fullSession = await stripe.checkout.sessions.retrieve(sessionObj.id, {
          expand: ['invoice']
        })
        if (fullSession.payment_status === 'paid') {
          await fulfillCheckoutSession(fullSession, event.id)
        }
        break
      }

      case 'charge.refunded': {
        const charge = event.data.object as Stripe.Charge
        const isFullRefund = charge.amount_refunded >= charge.amount
        const paymentIntentId =
          typeof charge.payment_intent === 'string'
            ? charge.payment_intent
            : charge.payment_intent?.id
        if (isFullRefund && paymentIntentId) {
          await handleRefundOrDispute({
            paymentIntentId,
            reason: 'refunded',
            stripeEventId: event.id
          })
        }
        break
      }

      case 'charge.dispute.created': {
        const dispute = event.data.object as Stripe.Dispute
        const paymentIntentId =
          typeof dispute.payment_intent === 'string'
            ? dispute.payment_intent
            : dispute.payment_intent?.id
        if (paymentIntentId) {
          await handleRefundOrDispute({
            paymentIntentId,
            reason: 'disputed',
            stripeEventId: event.id
          })
        }
        break
      }

      default:
        break
    }

    return NextResponse.json({ ok: true, received: event.type })
  } catch (error) {
    console.error(`Error handling Stripe event ${event.type} (${event.id}):`, error)
    return NextResponse.json({ ok: false, error: 'Webhook processing failed' }, { status: 500 })
  }
}
