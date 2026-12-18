import Stripe from 'stripe'
import type { OrderType, PaidEdition } from '@/db/schema'

const globalForStripe = globalThis as unknown as {
  stripeClient?: Stripe
}

export function getStripe(): Stripe {
  if (!globalForStripe.stripeClient) {
    const secretKey = process.env.STRIPE_SECRET_KEY?.trim()
    if (!secretKey) {
      throw new Error('STRIPE_SECRET_KEY environment variable is not set')
    }
    globalForStripe.stripeClient = new Stripe(secretKey, {
      typescript: true
    })
  }
  return globalForStripe.stripeClient
}

export function getAppBaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:3000'
  return url.replace(/\/+$/, '')
}

export function getPriceIdForOrderType(orderType: OrderType): string {
  const map: Record<OrderType, string | undefined> = {
    new_basic: process.env.STRIPE_PRICE_BASIC,
    new_pro: process.env.STRIPE_PRICE_PRO,
    upgrade_pro: process.env.STRIPE_PRICE_UPGRADE_BASIC_TO_PRO,
    renew_updates: process.env.STRIPE_PRICE_RENEW_PRO_1Y
  }
  const priceId = map[orderType]?.trim()
  if (!priceId) {
    throw new Error(`Stripe Price ID is not configured for order type: ${orderType}`)
  }
  return priceId
}

export function getRenewPriceId(edition: PaidEdition): string {
  const raw =
    edition === 'pro' ? process.env.STRIPE_PRICE_RENEW_PRO_1Y : process.env.STRIPE_PRICE_RENEW_BASIC_1Y
  const priceId = raw?.trim()
  if (!priceId) {
    throw new Error(`Stripe renewal Price ID is not configured for edition: ${edition}`)
  }
  return priceId
}

export async function createNewLicenseCheckoutSession(params: {
  edition: PaidEdition
  customerEmail?: string
  machineIdShort?: string
  appVersion?: string
  source?: string
}): Promise<Stripe.Checkout.Session> {
  const stripe = getStripe()
  const baseUrl = getAppBaseUrl()
  const orderType: OrderType = params.edition === 'pro' ? 'new_pro' : 'new_basic'
  const priceId = getPriceIdForOrderType(orderType)
  const automaticTaxEnabled = process.env.STRIPE_AUTOMATIC_TAX === 'true'

  return await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [{ price: priceId, quantity: 1 }],
    allow_promotion_codes: true,
    invoice_creation: {
      enabled: true
    },
    ...(automaticTaxEnabled ? { automatic_tax: { enabled: true } } : {}),
    ...(params.customerEmail ? { customer_email: params.customerEmail.trim().toLowerCase() } : {}),
    success_url: `${baseUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl}/pricing?edition=${params.edition}&canceled=1`,
    metadata: {
      action: orderType,
      edition: params.edition,
      ...(params.machineIdShort ? { mid: params.machineIdShort } : {}),
      ...(params.appVersion ? { appVersion: params.appVersion } : {}),
      ...(params.source ? { source: params.source } : {})
    }
  })
}

export async function createLicenseActionCheckoutSession(params: {
  action: 'upgrade_pro' | 'renew_updates'
  licenseId: string
  currentEdition: PaidEdition
  userId: string
  customerEmail: string
  stripeCustomerId?: string | null
}): Promise<Stripe.Checkout.Session> {
  const stripe = getStripe()
  const baseUrl = getAppBaseUrl()
  const priceId =
    params.action === 'upgrade_pro'
      ? getPriceIdForOrderType('upgrade_pro')
      : getRenewPriceId(params.currentEdition)
  const automaticTaxEnabled = process.env.STRIPE_AUTOMATIC_TAX === 'true'

  return await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [{ price: priceId, quantity: 1 }],
    allow_promotion_codes: true,
    invoice_creation: {
      enabled: true
    },
    ...(automaticTaxEnabled ? { automatic_tax: { enabled: true } } : {}),
    ...(params.stripeCustomerId
      ? { customer: params.stripeCustomerId }
      : { customer_email: params.customerEmail.trim().toLowerCase() }),
    success_url: `${baseUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl}/portal?canceled=1`,
    metadata: {
      action: params.action,
      license_id: params.licenseId,
      user_id: params.userId,
      edition: params.action === 'upgrade_pro' ? 'pro' : params.currentEdition
    }
  })
}
