import { and, desc, eq, gte, ilike, inArray, or } from 'drizzle-orm'
import {
  appReleasesTable,
  getDb,
  licenseActivationsTable,
  licenseAuditLogsTable,
  licensesTable,
  ordersTable,
  usersTable,
  type AuditAction,
  type LicenseStatus,
  type PaidEdition
} from '@/db'
import { sendLicenseFulfillmentEmail } from '@/lib/email'
import { generateLicenseKey, hashLicenseKey } from './crypto'
import { getMaxAnnualPortalUnbinds } from './portal'
import { LicenseApiError } from './service'

export interface AdminOverviewDto {
  metrics: {
    totalRevenueCents: number
    currency: string
    paidOrdersCount: number
    refundedOrDisputedCount: number
    totalLicenses: number
    activeBasicLicenses: number
    activeProLicenses: number
    upgradeToProCount: number
    activationsLast7Days: number
    offlineActivationsLast7Days: number
  }
  recentActivations: Array<{
    id: string
    licenseKey: string
    edition: PaidEdition
    customerEmail: string
    machineIdShort: string
    platform: string | null
    appVersion: string | null
    activationMode: string
    isActive: boolean
    activatedAt: string
  }>
  recentAuditLogs: Array<{
    id: string
    licenseId: string
    licenseKey: string
    actorType: string
    actorId: string | null
    action: string
    metadata: Record<string, unknown> | null
    createdAt: string
  }>
}

export interface AdminLicenseItemDto {
  id: string
  licenseKey: string
  edition: PaidEdition
  status: LicenseStatus
  updatesUntil: string
  updatesExpired: boolean
  usedAnnualUnbinds: number
  maxAnnualUnbinds: number
  notes: string | null
  createdAt: string
  customer: {
    id: string
    email: string
    name: string | null
  }
  activeDevice: {
    machineId: string
    machineIdShort: string
    deviceLabel: string | null
    platform: string | null
    appVersion: string | null
    activationMode: string
    activatedAt: string
  } | null
  orderSummary: {
    count: number
    totalPaidCents: number
    latestOrderStatus: string | null
  }
}

export async function getAdminOverviewStats(): Promise<AdminOverviewDto> {
  const db = getDb()
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)

  const [allOrders, allLicenses, recentActivationsRows, recentLogsRows] = await Promise.all([
    db.select().from(ordersTable),
    db.select().from(licensesTable),
    db
      .select({
        activation: licenseActivationsTable,
        license: licensesTable,
        user: usersTable
      })
      .from(licenseActivationsTable)
      .innerJoin(licensesTable, eq(licenseActivationsTable.licenseId, licensesTable.id))
      .innerJoin(usersTable, eq(licensesTable.userId, usersTable.id))
      .where(gte(licenseActivationsTable.activatedAt, sevenDaysAgo))
      .orderBy(desc(licenseActivationsTable.activatedAt))
      .limit(25),
    db
      .select({
        log: licenseAuditLogsTable,
        license: licensesTable
      })
      .from(licenseAuditLogsTable)
      .innerJoin(licensesTable, eq(licenseAuditLogsTable.licenseId, licensesTable.id))
      .orderBy(desc(licenseAuditLogsTable.createdAt))
      .limit(20)
  ])

  const paidOrders = allOrders.filter((o) => o.status === 'paid')
  const totalRevenueCents = paidOrders.reduce((acc, o) => acc + o.amountCents, 0)
  const refundedOrDisputedCount = allOrders.filter((o) => o.status !== 'paid').length
  const upgradeToProCount = paidOrders.filter((o) => o.orderType === 'upgrade_pro').length
  const activeBasicLicenses = allLicenses.filter(
    (l) => l.status === 'active' && l.edition === 'basic'
  ).length
  const activeProLicenses = allLicenses.filter(
    (l) => l.status === 'active' && l.edition === 'pro'
  ).length

  return {
    metrics: {
      totalRevenueCents,
      currency: paidOrders[0]?.currency || 'usd',
      paidOrdersCount: paidOrders.length,
      refundedOrDisputedCount,
      totalLicenses: allLicenses.length,
      activeBasicLicenses,
      activeProLicenses,
      upgradeToProCount,
      activationsLast7Days: recentActivationsRows.length,
      offlineActivationsLast7Days: recentActivationsRows.filter(
        (r) => r.activation.activationMode === 'offline_token'
      ).length
    },
    recentActivations: recentActivationsRows.map((r) => ({
      id: r.activation.id,
      licenseKey: r.license.licenseKey,
      edition: r.license.edition,
      customerEmail: r.user.email,
      machineIdShort: r.activation.machineIdShort,
      platform: r.activation.platform,
      appVersion: r.activation.appVersion,
      activationMode: r.activation.activationMode,
      isActive: r.activation.isActive,
      activatedAt: r.activation.activatedAt.toISOString()
    })),
    recentAuditLogs: recentLogsRows.map((r) => ({
      id: r.log.id,
      licenseId: r.log.licenseId,
      licenseKey: r.license.licenseKey,
      actorType: r.log.actorType,
      actorId: r.log.actorId,
      action: r.log.action,
      metadata: r.log.metadata ?? null,
      createdAt: r.log.createdAt.toISOString()
    }))
  }
}

/**
 * Global search across email, license key, machineId, and Stripe session/paymentIntent IDs.
 */
export async function searchAdminLicenses(rawQuery?: string): Promise<AdminLicenseItemDto[]> {
  const db = getDb()
  const q = rawQuery?.trim() || ''

  let matchedLicenseIds: string[] | null = null

  if (q) {
    const pattern = `%${q}%`
    const [directMatches, activationMatches, orderMatches] = await Promise.all([
      db
        .select({ id: licensesTable.id })
        .from(licensesTable)
        .innerJoin(usersTable, eq(licensesTable.userId, usersTable.id))
        .where(
          or(
            ilike(usersTable.email, pattern),
            ilike(usersTable.name, pattern),
            ilike(licensesTable.licenseKey, pattern),
            ilike(licensesTable.notes, pattern)
          )
        )
        .limit(50),
      db
        .select({ licenseId: licenseActivationsTable.licenseId })
        .from(licenseActivationsTable)
        .where(
          or(
            ilike(licenseActivationsTable.machineId, pattern),
            ilike(licenseActivationsTable.machineIdShort, pattern),
            ilike(licenseActivationsTable.deviceLabel, pattern)
          )
        )
        .limit(50),
      db
        .select({ licenseId: ordersTable.licenseId })
        .from(ordersTable)
        .where(
          or(
            ilike(ordersTable.stripeCheckoutSessionId, pattern),
            ilike(ordersTable.stripePaymentIntentId, pattern)
          )
        )
        .limit(50)
    ])

    const idSet = new Set<string>()
    for (const r of directMatches) idSet.add(r.id)
    for (const r of activationMatches) idSet.add(r.licenseId)
    for (const r of orderMatches) {
      if (r.licenseId) idSet.add(r.licenseId)
    }

    if (idSet.size === 0) return []
    matchedLicenseIds = [...idSet]
  }

  const baseQuery = db
    .select({
      license: licensesTable,
      user: usersTable
    })
    .from(licensesTable)
    .innerJoin(usersTable, eq(licensesTable.userId, usersTable.id))

  const rows = matchedLicenseIds
    ? await baseQuery
        .where(inArray(licensesTable.id, matchedLicenseIds))
        .orderBy(desc(licensesTable.createdAt))
        .limit(60)
    : await baseQuery.orderBy(desc(licensesTable.createdAt)).limit(60)

  if (rows.length === 0) return []

  const licenseIds = rows.map((r) => r.license.id)
  const [activeSeats, orders] = await Promise.all([
    db
      .select()
      .from(licenseActivationsTable)
      .where(
        and(
          inArray(licenseActivationsTable.licenseId, licenseIds),
          eq(licenseActivationsTable.isActive, true)
        )
      ),
    db
      .select()
      .from(ordersTable)
      .where(inArray(ordersTable.licenseId, licenseIds))
      .orderBy(desc(ordersTable.createdAt))
  ])

  const now = new Date()
  const currentYear = now.getUTCFullYear()
  const maxAnnual = getMaxAnnualPortalUnbinds()

  const activeSeatMap = new Map(activeSeats.map((s) => [s.licenseId, s]))

  return rows.map(({ license, user }) => {
    const seat = activeSeatMap.get(license.id) ?? null
    const licOrders = orders.filter((o) => o.licenseId === license.id)
    const usedThisYear =
      license.manualUnbindsResetYear === currentYear ? license.manualUnbindsYear : 0

    return {
      id: license.id,
      licenseKey: license.licenseKey,
      edition: license.edition,
      status: license.status,
      updatesUntil: license.updatesUntil.toISOString(),
      updatesExpired: license.updatesUntil.getTime() < now.getTime(),
      usedAnnualUnbinds: usedThisYear,
      maxAnnualUnbinds: maxAnnual,
      notes: license.notes,
      createdAt: license.createdAt.toISOString(),
      customer: {
        id: user.id,
        email: user.email,
        name: user.name
      },
      activeDevice: seat
        ? {
            machineId: seat.machineId,
            machineIdShort: seat.machineIdShort,
            deviceLabel: seat.deviceLabel,
            platform: seat.platform,
            appVersion: seat.appVersion,
            activationMode: seat.activationMode,
            activatedAt: seat.activatedAt.toISOString()
          }
        : null,
      orderSummary: {
        count: licOrders.length,
        totalPaidCents: licOrders
          .filter((o) => o.status === 'paid')
          .reduce((acc, o) => acc + o.amountCents, 0),
        latestOrderStatus: licOrders[0]?.status ?? null
      }
    }
  })
}

export async function issueManualLicenseByAdmin(params: {
  adminEmail: string
  customerEmail: string
  customerName?: string
  edition: PaidEdition
  updatesDays: number
  notes?: string
  sendEmail?: boolean
}): Promise<{ licenseId: string; licenseKey: string; updatesUntil: string }> {
  const db = getDb()
  const email = params.customerEmail.trim().toLowerCase()
  const now = new Date()
  const updatesUntil = new Date(now.getTime() + params.updatesDays * 24 * 60 * 60 * 1000)
  const licenseKey = generateLicenseKey(params.edition)
  const keyHash = hashLicenseKey(licenseKey)

  const created = await db.transaction(async (tx) => {
    let [user] = await tx.select().from(usersTable).where(eq(usersTable.email, email)).limit(1)
    if (!user) {
      ;[user] = await tx
        .insert(usersTable)
        .values({
          email,
          name: params.customerName?.trim() || null,
          role: 'customer'
        })
        .returning()
    }

    const [license] = await tx
      .insert(licensesTable)
      .values({
        userId: user.id,
        licenseKey,
        keyHash,
        edition: params.edition,
        status: 'active',
        maxSeats: 1,
        updatesUntil,
        manualUnbindsYear: 0,
        manualUnbindsResetYear: now.getUTCFullYear(),
        notes: params.notes?.trim() || `Manually issued by ${params.adminEmail}`
      })
      .returning()

    await tx.insert(licenseAuditLogsTable).values({
      licenseId: license.id,
      actorType: 'admin',
      actorId: params.adminEmail,
      action: 'issued',
      metadata: {
        manual: true,
        edition: params.edition,
        updatesDays: params.updatesDays,
        notes: params.notes?.trim() || null
      }
    })

    return { license, user }
  })

  if (params.sendEmail) {
    try {
      await sendLicenseFulfillmentEmail({
        to: email,
        customerName: created.user.name,
        edition: params.edition,
        licenseKey,
        updatesUntil,
        orderType: params.edition === 'pro' ? 'new_pro' : 'new_basic'
      })
    } catch (error) {
      console.error('Manual license created, but email delivery failed:', error)
    }
  }

  return {
    licenseId: created.license.id,
    licenseKey,
    updatesUntil: updatesUntil.toISOString()
  }
}

export type AdminLicenseMutation =
  | { operation: 'set_status'; status: LicenseStatus; reason?: string }
  | { operation: 'reset_unbinds' }
  | { operation: 'force_unbind' }
  | { operation: 'extend_updates'; days: number }
  | { operation: 'set_edition'; edition: PaidEdition }

export async function mutateLicenseByAdmin(params: {
  adminEmail: string
  licenseId: string
  mutation: AdminLicenseMutation
}): Promise<{ ok: true }> {
  const db = getDb()
  const now = new Date()

  await db.transaction(async (tx) => {
    const [license] = await tx
      .select()
      .from(licensesTable)
      .where(eq(licensesTable.id, params.licenseId))
      .limit(1)

    if (!license) {
      throw new LicenseApiError(404, 'LICENSE_NOT_FOUND', 'License not found.')
    }

    const m = params.mutation

    if (m.operation === 'set_status') {
      await tx
        .update(licensesTable)
        .set({ status: m.status, updatedAt: now })
        .where(eq(licensesTable.id, license.id))

      if (m.status === 'revoked') {
        await tx
          .update(licenseActivationsTable)
          .set({ isActive: false, deactivatedAt: now, deactivatedSource: 'admin' })
          .where(
            and(
              eq(licenseActivationsTable.licenseId, license.id),
              eq(licenseActivationsTable.isActive, true)
            )
          )
      }

      const action: AuditAction =
        m.status === 'revoked' ? 'revoked' : m.status === 'suspended' ? 'suspended' : 'restored'
      await tx.insert(licenseAuditLogsTable).values({
        licenseId: license.id,
        actorType: 'admin',
        actorId: params.adminEmail,
        action,
        metadata: { previousStatus: license.status, nextStatus: m.status, reason: m.reason ?? null }
      })
      return
    }

    if (m.operation === 'reset_unbinds') {
      await tx
        .update(licensesTable)
        .set({
          manualUnbindsYear: 0,
          manualUnbindsResetYear: now.getUTCFullYear(),
          updatedAt: now
        })
        .where(eq(licensesTable.id, license.id))

      await tx.insert(licenseAuditLogsTable).values({
        licenseId: license.id,
        actorType: 'admin',
        actorId: params.adminEmail,
        action: 'restored',
        metadata: {
          note: 'Reset annual portal force-unbind counter to 0',
          previousCount: license.manualUnbindsYear
        }
      })
      return
    }

    if (m.operation === 'force_unbind') {
      const released = await tx
        .update(licenseActivationsTable)
        .set({ isActive: false, deactivatedAt: now, deactivatedSource: 'admin' })
        .where(
          and(
            eq(licenseActivationsTable.licenseId, license.id),
            eq(licenseActivationsTable.isActive, true)
          )
        )
        .returning({ machineIdShort: licenseActivationsTable.machineIdShort })

      await tx.insert(licenseAuditLogsTable).values({
        licenseId: license.id,
        actorType: 'admin',
        actorId: params.adminEmail,
        action: 'force_unbound',
        metadata: {
          releasedMachineIdShort: released[0]?.machineIdShort ?? null,
          quotaConsumed: false
        }
      })
      return
    }

    if (m.operation === 'extend_updates') {
      const base = license.updatesUntil > now ? license.updatesUntil : now
      const nextUpdatesUntil = new Date(base.getTime() + m.days * 24 * 60 * 60 * 1000)

      await tx
        .update(licensesTable)
        .set({ updatesUntil: nextUpdatesUntil, updatedAt: now })
        .where(eq(licensesTable.id, license.id))

      await tx.insert(licenseAuditLogsTable).values({
        licenseId: license.id,
        actorType: 'admin',
        actorId: params.adminEmail,
        action: 'renewed',
        metadata: {
          daysAdded: m.days,
          previousUpdatesUntil: license.updatesUntil.toISOString(),
          nextUpdatesUntil: nextUpdatesUntil.toISOString()
        }
      })
      return
    }

    if (m.operation === 'set_edition') {
      await tx
        .update(licensesTable)
        .set({ edition: m.edition, updatedAt: now })
        .where(eq(licensesTable.id, license.id))

      await tx.insert(licenseAuditLogsTable).values({
        licenseId: license.id,
        actorType: 'admin',
        actorId: params.adminEmail,
        action: 'upgraded',
        metadata: { previousEdition: license.edition, nextEdition: m.edition }
      })
    }
  })

  return { ok: true }
}

export async function getLicenseAuditLogsByAdmin(licenseId: string) {
  const db = getDb()
  const logs = await db
    .select()
    .from(licenseAuditLogsTable)
    .where(eq(licenseAuditLogsTable.licenseId, licenseId))
    .orderBy(desc(licenseAuditLogsTable.createdAt))
    .limit(50)

  return logs.map((l) => ({
    id: l.id,
    actorType: l.actorType,
    actorId: l.actorId,
    action: l.action,
    metadata: l.metadata ?? null,
    createdAt: l.createdAt.toISOString()
  }))
}

export async function listAppReleasesAdmin() {
  const db = getDb()
  const rows = await db
    .select()
    .from(appReleasesTable)
    .orderBy(desc(appReleasesTable.publishedAt))

  return rows.map((r) => ({
    version: r.version,
    publishedAt: r.publishedAt.toISOString(),
    minRequiredEdition: r.minRequiredEdition,
    releaseNotes: r.releaseNotes
  }))
}

export async function upsertAppReleaseAdmin(params: {
  version: string
  publishedAt: Date
  minRequiredEdition?: string | null
  releaseNotes?: string | null
}) {
  const db = getDb()
  const version = params.version.trim().replace(/^v/i, '')

  const [saved] = await db
    .insert(appReleasesTable)
    .values({
      version,
      publishedAt: params.publishedAt,
      minRequiredEdition: params.minRequiredEdition?.trim() || 'free',
      releaseNotes: params.releaseNotes?.trim() || null
    })
    .onConflictDoUpdate({
      target: appReleasesTable.version,
      set: {
        publishedAt: params.publishedAt,
        minRequiredEdition: params.minRequiredEdition?.trim() || 'free',
        releaseNotes: params.releaseNotes?.trim() || null
      }
    })
    .returning()

  return {
    version: saved.version,
    publishedAt: saved.publishedAt.toISOString(),
    minRequiredEdition: saved.minRequiredEdition,
    releaseNotes: saved.releaseNotes
  }
}

export async function deleteAppReleaseAdmin(version: string): Promise<{ deleted: boolean }> {
  const db = getDb()
  const deleted = await db
    .delete(appReleasesTable)
    .where(eq(appReleasesTable.version, version.trim()))
    .returning({ version: appReleasesTable.version })
  return { deleted: deleted.length > 0 }
}
