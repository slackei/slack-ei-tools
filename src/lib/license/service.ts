import { and, desc, eq } from 'drizzle-orm'
import type Stripe from 'stripe'
import {
  appReleasesTable,
  getDb,
  licenseActivationsTable,
  licenseAuditLogsTable,
  licensesTable,
  ordersTable,
  usersTable,
  type OrderType,
  type PaidEdition
} from '@/db'
import { sendLicenseFulfillmentEmail } from '@/lib/email'
import {
  formatShortMachineId,
  generateLicenseKey,
  hashLicenseKey,
  normalizeLicenseKey,
  signLicenseCertificate,
  type SignedLicenseCertificate
} from './crypto'

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000

export class LicenseApiError extends Error {
  public readonly status: number
  public readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'LicenseApiError'
    this.status = status
    this.code = code
  }
}

function addOneYear(from: Date): Date {
  return new Date(from.getTime() + ONE_YEAR_MS)
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

/**
 * Checks whether the client `appVersion` was published on or before `updatesUntil`.
 * Versions released within the 1-year updates window remain perpetually activatable.
 */
async function assertVersionWithinUpdatesWindow(
  appVersion: string | undefined,
  updatesUntil: Date
): Promise<void> {
  const db = getDb()
  const cleanVersion = appVersion?.trim()

  let versionReleaseDate = new Date()
  if (cleanVersion) {
    const [release] = await db
      .select()
      .from(appReleasesTable)
      .where(eq(appReleasesTable.version, cleanVersion))
      .limit(1)
    if (release) {
      versionReleaseDate = release.publishedAt
    }
  }

  if (versionReleaseDate.getTime() > updatesUntil.getTime()) {
    const endDate = updatesUntil.toISOString().slice(0, 10)
    throw new LicenseApiError(
      403,
      'UPDATES_WINDOW_EXPIRED',
      `Your 1-year free updates window ended on ${endDate}. Renew your updates package in the Customer Portal to activate v${cleanVersion || 'latest'}, or continue using earlier versions perpetually.`
    )
  }
}

/**
 * Online activation called by `slack-ei-electron` (`POST /api/v1/license/activate`).
 * Strictly enforces 1 active device seat per License Key and returns an Ed25519 certificate
 * with `expiresAt: null` (perpetual for the activated version).
 */
export async function activateOnlineLicense(params: {
  licenseKey: string
  machineId: string
  appVersion?: string
  platform?: string
  ip?: string
}): Promise<{ certificate: SignedLicenseCertificate }> {
  const db = getDb()
  const normalizedKey = normalizeLicenseKey(params.licenseKey)
  const keyHash = hashLicenseKey(normalizedKey)
  const machineId = params.machineId.trim()

  const rows = await db
    .select({
      license: licensesTable,
      user: usersTable
    })
    .from(licensesTable)
    .innerJoin(usersTable, eq(licensesTable.userId, usersTable.id))
    .where(eq(licensesTable.keyHash, keyHash))
    .limit(1)

  if (rows.length === 0) {
    throw new LicenseApiError(404, 'INVALID_LICENSE_KEY', 'License key not found.')
  }

  const { license, user } = rows[0]

  if (license.status === 'revoked') {
    throw new LicenseApiError(
      403,
      'LICENSE_REVOKED',
      'This license key has been revoked (e.g., due to a refund or dispute).'
    )
  }

  if (license.status === 'suspended') {
    throw new LicenseApiError(
      403,
      'LICENSE_SUSPENDED',
      'This license key is currently suspended. Please contact support.'
    )
  }

  await assertVersionWithinUpdatesWindow(params.appVersion, license.updatesUntil)

  const now = new Date()
  const shortMid = formatShortMachineId(machineId)

  await db.transaction(async (tx) => {
    const activeSeats = await tx
      .select()
      .from(licenseActivationsTable)
      .where(
        and(
          eq(licenseActivationsTable.licenseId, license.id),
          eq(licenseActivationsTable.isActive, true)
        )
      )

    const sameDevice = activeSeats.find((seat) => seat.machineId === machineId)
    if (sameDevice) {
      await tx
        .update(licenseActivationsTable)
        .set({
          lastSeenAt: now,
          appVersion: params.appVersion ?? sameDevice.appVersion,
          platform: params.platform ?? sameDevice.platform
        })
        .where(eq(licenseActivationsTable.id, sameDevice.id))
      return
    }

    if (activeSeats.length >= license.maxSeats) {
      const bound = activeSeats[0]
      throw new LicenseApiError(
        409,
        'DEVICE_LIMIT_REACHED',
        `This license is already active on another device (${bound.machineIdShort}${bound.platform ? ` · ${bound.platform}` : ''}). Deactivate it in Thread EI on that device or unbind it in the Customer Portal.`
      )
    }

    try {
      await tx.insert(licenseActivationsTable).values({
        licenseId: license.id,
        machineId,
        machineIdShort: shortMid,
        platform: params.platform ?? null,
        appVersion: params.appVersion ?? null,
        activationMode: 'online',
        isActive: true,
        activatedAt: now,
        lastSeenAt: now
      })
    } catch (error) {
      const pgCode = (error as { code?: string })?.code
      if (pgCode === '23505') {
        throw new LicenseApiError(
          409,
          'DEVICE_LIMIT_REACHED',
          'This license was just activated on another device. Unbind the other device in the Customer Portal first.'
        )
      }
      throw error
    }

    await tx.insert(licenseAuditLogsTable).values({
      licenseId: license.id,
      actorType: 'client_api',
      actorId: machineId,
      action: 'activated',
      metadata: {
        machineIdShort: shortMid,
        platform: params.platform ?? null,
        appVersion: params.appVersion ?? null,
        ip: params.ip ?? null
      }
    })
  })

  const certificate = signLicenseCertificate({
    version: 1,
    licenseId: license.licenseKey,
    edition: license.edition,
    email: user.email,
    ...(user.name ? { customerName: user.name } : {}),
    machineId,
    issuedAt: now.toISOString(),
    // Perpetual license for the activated build; updates window is enforced at activation time
    expiresAt: null,
    updatesUntil: license.updatesUntil.toISOString()
  })

  return { certificate }
}

/**
 * Releases the active seat cleanly when the customer clicks "Deactivate" inside Slack EI.
 * Does NOT consume annual portal force-unbind quota.
 */
export async function deactivateOnlineLicense(params: {
  licenseId: string
  machineId: string
  ip?: string
}): Promise<{ released: boolean }> {
  const db = getDb()
  const keyHash = hashLicenseKey(params.licenseId)
  const machineId = params.machineId.trim()

  const [license] = await db
    .select()
    .from(licensesTable)
    .where(eq(licensesTable.keyHash, keyHash))
    .limit(1)

  if (!license) {
    return { released: false }
  }

  const now = new Date()
  const updated = await db
    .update(licenseActivationsTable)
    .set({
      isActive: false,
      deactivatedAt: now,
      deactivatedSource: 'client'
    })
    .where(
      and(
        eq(licenseActivationsTable.licenseId, license.id),
        eq(licenseActivationsTable.machineId, machineId),
        eq(licenseActivationsTable.isActive, true)
      )
    )
    .returning({ id: licenseActivationsTable.id })

  if (updated.length > 0) {
    await db.insert(licenseAuditLogsTable).values({
      licenseId: license.id,
      actorType: 'client_api',
      actorId: machineId,
      action: 'deactivated',
      metadata: {
        source: 'client',
        ip: params.ip ?? null
      }
    })
    return { released: true }
  }

  return { released: false }
}

export interface FulfilledOrderResult {
  alreadyFulfilled: boolean
  orderId: string
  orderType: OrderType
  edition: PaidEdition
  licenseKey: string
  email: string
  updatesUntil: Date
  invoicePdfUrl: string | null
}

/**
 * Idempotently fulfills a paid Stripe Checkout Session.
 * Called both by `/api/webhooks/stripe` and as a race-free fallback by `/api/checkout/session`.
 */
export async function fulfillCheckoutSession(
  session: Stripe.Checkout.Session,
  stripeEventId?: string | null
): Promise<FulfilledOrderResult> {
  if (session.payment_status !== 'paid') {
    throw new Error(`Checkout session ${session.id} is not paid (status: ${session.payment_status})`)
  }

  const db = getDb()

  // Fast idempotency check by checkout session ID
  const existingOrderRows = await db
    .select({
      order: ordersTable,
      license: licensesTable,
      user: usersTable
    })
    .from(ordersTable)
    .innerJoin(usersTable, eq(ordersTable.userId, usersTable.id))
    .innerJoin(licensesTable, eq(ordersTable.licenseId, licensesTable.id))
    .where(eq(ordersTable.stripeCheckoutSessionId, session.id))
    .limit(1)

  if (existingOrderRows.length > 0) {
    const row = existingOrderRows[0]
    return {
      alreadyFulfilled: true,
      orderId: row.order.id,
      orderType: row.order.orderType,
      edition: row.license.edition,
      licenseKey: row.license.licenseKey,
      email: row.user.email,
      updatesUntil: row.license.updatesUntil,
      invoicePdfUrl: row.order.invoicePdfUrl
    }
  }

  const rawEmail = session.customer_details?.email || session.customer_email
  if (!rawEmail) {
    throw new Error(`Checkout session ${session.id} has no customer email`)
  }
  const email = normalizeEmail(rawEmail)
  const customerName = session.customer_details?.name?.trim() || null
  const stripeCustomerId =
    typeof session.customer === 'string' ? session.customer : session.customer?.id || null
  const paymentIntentId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id || null

  let invoicePdfUrl: string | null = null
  if (session.invoice && typeof session.invoice === 'object' && 'hosted_invoice_url' in session.invoice) {
    invoicePdfUrl = session.invoice.hosted_invoice_url || session.invoice.invoice_pdf || null
  }

  const actionMeta = (session.metadata?.action || 'new_pro') as OrderType
  const validOrderTypes: OrderType[] = ['new_basic', 'new_pro', 'upgrade_pro', 'renew_updates']
  const orderType: OrderType = validOrderTypes.includes(actionMeta) ? actionMeta : 'new_pro'
  const now = new Date()

  const fulfilled = await db.transaction(async (tx) => {
    // Double-check inside transaction to handle concurrent webhook + success-page calls
    const [existingInTx] = await tx
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.stripeCheckoutSessionId, session.id))
      .limit(1)

    if (existingInTx && existingInTx.licenseId) {
      const [lic] = await tx
        .select()
        .from(licensesTable)
        .where(eq(licensesTable.id, existingInTx.licenseId))
        .limit(1)
      if (lic) {
        return {
          alreadyFulfilled: true,
          orderId: existingInTx.id,
          orderType: existingInTx.orderType,
          edition: lic.edition,
          licenseKey: lic.licenseKey,
          email,
          updatesUntil: lic.updatesUntil,
          invoicePdfUrl: existingInTx.invoicePdfUrl
        }
      }
    }

    // 1. Upsert customer account by normalized Stripe billing email
    let [user] = await tx.select().from(usersTable).where(eq(usersTable.email, email)).limit(1)
    if (!user) {
      ;[user] = await tx
        .insert(usersTable)
        .values({
          email,
          name: customerName,
          stripeCustomerId,
          role: 'customer'
        })
        .returning()
    } else if ((!user.stripeCustomerId && stripeCustomerId) || (!user.name && customerName)) {
      ;[user] = await tx
        .update(usersTable)
        .set({
          stripeCustomerId: user.stripeCustomerId ?? stripeCustomerId,
          name: user.name ?? customerName
        })
        .where(eq(usersTable.id, user.id))
        .returning()
    }

    // 2. Provision new license OR upgrade/renew existing license in place
    let licenseRecord: typeof licensesTable.$inferSelect

    if (
      (orderType === 'upgrade_pro' || orderType === 'renew_updates') &&
      session.metadata?.license_id
    ) {
      const [existingLic] = await tx
        .select()
        .from(licensesTable)
        .where(eq(licensesTable.id, session.metadata.license_id))
        .limit(1)

      if (!existingLic) {
        throw new Error(`Target license not found for ${orderType}: ${session.metadata.license_id}`)
      }

      let nextUpdatesUntil: Date
      if (orderType === 'upgrade_pro') {
        // Basic -> Pro upgrade: guarantee at least 1 full year of updates from upgrade date,
        // without stacking +1 year on top of existing remaining time.
        const oneYearFromNow = addOneYear(now)
        nextUpdatesUntil =
          existingLic.updatesUntil.getTime() > oneYearFromNow.getTime()
            ? existingLic.updatesUntil
            : oneYearFromNow
      } else {
        // Annual updates renewal: extend +1 year from current updatesUntil if active, or from now if expired.
        const baseDate = existingLic.updatesUntil > now ? existingLic.updatesUntil : now
        nextUpdatesUntil = addOneYear(baseDate)
      }
      const nextEdition: PaidEdition = orderType === 'upgrade_pro' ? 'pro' : existingLic.edition

      ;[licenseRecord] = await tx
        .update(licensesTable)
        .set({
          edition: nextEdition,
          updatesUntil: nextUpdatesUntil,
          updatedAt: now
        })
        .where(eq(licensesTable.id, existingLic.id))
        .returning()

      await tx.insert(licenseAuditLogsTable).values({
        licenseId: licenseRecord.id,
        actorType: 'system_webhook',
        actorId: stripeEventId ?? session.id,
        action: orderType === 'upgrade_pro' ? 'upgraded' : 'renewed',
        metadata: {
          previousEdition: existingLic.edition,
          nextEdition,
          previousUpdatesUntil: existingLic.updatesUntil.toISOString(),
          nextUpdatesUntil: nextUpdatesUntil.toISOString()
        }
      })
    } else {
      const edition: PaidEdition = orderType === 'new_basic' ? 'basic' : 'pro'
      const licenseKey = generateLicenseKey(edition)
      const keyHash = hashLicenseKey(licenseKey)
      const updatesUntil = addOneYear(now)

      ;[licenseRecord] = await tx
        .insert(licensesTable)
        .values({
          userId: user.id,
          licenseKey,
          keyHash,
          edition,
          status: 'active',
          maxSeats: 1,
          updatesUntil,
          manualUnbindsYear: 0,
          manualUnbindsResetYear: now.getUTCFullYear()
        })
        .returning()

      await tx.insert(licenseAuditLogsTable).values({
        licenseId: licenseRecord.id,
        actorType: 'system_webhook',
        actorId: stripeEventId ?? session.id,
        action: 'issued',
        metadata: {
          edition,
          checkoutSessionId: session.id,
          updatesUntil: updatesUntil.toISOString()
        }
      })
    }

    // 3. Record immutable order row
    const [order] = await tx
      .insert(ordersTable)
      .values({
        userId: user.id,
        licenseId: licenseRecord.id,
        stripeCheckoutSessionId: session.id,
        stripePaymentIntentId: paymentIntentId,
        stripeEventId: stripeEventId ?? null,
        orderType,
        amountCents: session.amount_total ?? 0,
        currency: session.currency ?? 'usd',
        status: 'paid',
        invoicePdfUrl
      })
      .returning()

    return {
      alreadyFulfilled: false,
      orderId: order.id,
      orderType,
      edition: licenseRecord.edition,
      licenseKey: licenseRecord.licenseKey,
      email,
      updatesUntil: licenseRecord.updatesUntil,
      invoicePdfUrl
    }
  })

  if (!fulfilled.alreadyFulfilled) {
    // Non-blocking email delivery (failures logged without rolling back paid fulfillment)
    try {
      await sendLicenseFulfillmentEmail({
        to: email,
        customerName,
        edition: fulfilled.edition,
        licenseKey: fulfilled.licenseKey,
        updatesUntil: fulfilled.updatesUntil,
        orderType: fulfilled.orderType,
        invoicePdfUrl: fulfilled.invoicePdfUrl
      })
    } catch (error) {
      console.error('Failed to send fulfillment email:', error)
    }
  }

  return fulfilled
}

/**
 * Automatically revokes or downgrades a license upon full Stripe refund or dispute.
 */
export async function handleRefundOrDispute(params: {
  paymentIntentId: string
  reason: 'refunded' | 'disputed'
  stripeEventId: string
}): Promise<{ handled: boolean }> {
  const db = getDb()

  const [order] = await db
    .select()
    .from(ordersTable)
    .where(eq(ordersTable.stripePaymentIntentId, params.paymentIntentId))
    .orderBy(desc(ordersTable.createdAt))
    .limit(1)

  if (!order || !order.licenseId) {
    return { handled: false }
  }

  const now = new Date()
  await db.transaction(async (tx) => {
    await tx
      .update(ordersTable)
      .set({ status: params.reason })
      .where(eq(ordersTable.id, order.id))

    if (order.orderType === 'upgrade_pro') {
      // Revert Basic -> Pro upgrade back to Basic
      await tx
        .update(licensesTable)
        .set({ edition: 'basic', updatedAt: now })
        .where(eq(licensesTable.id, order.licenseId!))
    } else if (order.orderType === 'new_basic' || order.orderType === 'new_pro') {
      // Revoke newly purchased license & release its active seat
      await tx
        .update(licensesTable)
        .set({ status: 'revoked', updatedAt: now })
        .where(eq(licensesTable.id, order.licenseId!))

      await tx
        .update(licenseActivationsTable)
        .set({
          isActive: false,
          deactivatedAt: now,
          deactivatedSource: 'admin'
        })
        .where(
          and(
            eq(licenseActivationsTable.licenseId, order.licenseId!),
            eq(licenseActivationsTable.isActive, true)
          )
        )
    }

    await tx.insert(licenseAuditLogsTable).values({
      licenseId: order.licenseId!,
      actorType: 'system_webhook',
      actorId: params.stripeEventId,
      action: 'revoked',
      metadata: {
        reason: params.reason,
        orderId: order.id,
        orderType: order.orderType,
        paymentIntentId: params.paymentIntentId
      }
    })
  })

  return { handled: true }
}
