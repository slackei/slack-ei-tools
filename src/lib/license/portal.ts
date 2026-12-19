import { and, desc, eq, inArray } from 'drizzle-orm'
import {
  appReleasesTable,
  getDb,
  licenseActivationsTable,
  licenseAuditLogsTable,
  licensesTable,
  ordersTable,
  usersTable,
  type ActivationMode,
  type LicenseStatus,
  type OrderStatus,
  type OrderType,
  type PaidEdition
} from '@/db'
import {
  encodeOfflineLicenseToken,
  formatShortMachineId,
  signLicenseCertificate
} from './crypto'
import { LicenseApiError } from './service'

export function getMaxAnnualPortalUnbinds(): number {
  const parsed = Number(process.env.PORTAL_MAX_ANNUAL_UNBINDS || '3')
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 3
}

export interface PortalActivationDto {
  id: string
  machineId: string
  machineIdShort: string
  deviceLabel: string | null
  platform: string | null
  appVersion: string | null
  activationMode: ActivationMode
  isActive: boolean
  activatedAt: string
  lastSeenAt: string
  deactivatedAt: string | null
  deactivatedSource: string | null
}

export interface PortalLicenseDto {
  id: string
  licenseKey: string
  edition: PaidEdition
  status: LicenseStatus
  maxSeats: number
  updatesUntil: string
  updatesExpired: boolean
  usedAnnualUnbinds: number
  maxAnnualUnbinds: number
  remainingAnnualUnbinds: number
  createdAt: string
  activeDevice: PortalActivationDto | null
  recentHistory: PortalActivationDto[]
}

export interface PortalOrderDto {
  id: string
  licenseId: string | null
  orderType: OrderType
  amountCents: number
  currency: string
  status: OrderStatus
  invoicePdfUrl: string | null
  createdAt: string
}

export interface PortalReleaseDto {
  version: string
  publishedAt: string
}

export interface PortalSummaryDto {
  user: {
    id: string
    email: string
    name: string | null
    role: string
  }
  licenses: PortalLicenseDto[]
  orders: PortalOrderDto[]
  releases: PortalReleaseDto[]
}

export async function getCustomerPortalSummary(userId: string): Promise<PortalSummaryDto> {
  const db = getDb()
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1)
  if (!user) {
    throw new LicenseApiError(404, 'USER_NOT_FOUND', 'Account not found.')
  }

  const [licenses, orders, releases] = await Promise.all([
    db
      .select()
      .from(licensesTable)
      .where(eq(licensesTable.userId, userId))
      .orderBy(desc(licensesTable.createdAt)),
    db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.userId, userId))
      .orderBy(desc(ordersTable.createdAt)),
    db.select().from(appReleasesTable).orderBy(desc(appReleasesTable.publishedAt))
  ])

  const licenseIds = licenses.map((l) => l.id)
  const activations =
    licenseIds.length > 0
      ? await db
          .select()
          .from(licenseActivationsTable)
          .where(inArray(licenseActivationsTable.licenseId, licenseIds))
          .orderBy(desc(licenseActivationsTable.activatedAt))
      : []

  const now = new Date()
  const currentYear = now.getUTCFullYear()
  const maxAnnual = getMaxAnnualPortalUnbinds()

  const mappedLicenses: PortalLicenseDto[] = licenses.map((lic) => {
    const licActs = activations
      .filter((a) => a.licenseId === lic.id)
      .map<PortalActivationDto>((a) => ({
        id: a.id,
        machineId: a.machineId,
        machineIdShort: a.machineIdShort,
        deviceLabel: a.deviceLabel,
        platform: a.platform,
        appVersion: a.appVersion,
        activationMode: a.activationMode,
        isActive: a.isActive,
        activatedAt: a.activatedAt.toISOString(),
        lastSeenAt: a.lastSeenAt.toISOString(),
        deactivatedAt: a.deactivatedAt ? a.deactivatedAt.toISOString() : null,
        deactivatedSource: a.deactivatedSource
      }))

    const activeDevice = licActs.find((a) => a.isActive) ?? null
    const recentHistory = licActs.filter((a) => !a.isActive).slice(0, 5)
    const usedThisYear =
      lic.manualUnbindsResetYear === currentYear ? lic.manualUnbindsYear : 0

    return {
      id: lic.id,
      licenseKey: lic.licenseKey,
      edition: lic.edition,
      status: lic.status,
      maxSeats: lic.maxSeats,
      updatesUntil: lic.updatesUntil.toISOString(),
      updatesExpired: lic.updatesUntil.getTime() < now.getTime(),
      usedAnnualUnbinds: usedThisYear,
      maxAnnualUnbinds: maxAnnual,
      remainingAnnualUnbinds: Math.max(0, maxAnnual - usedThisYear),
      createdAt: lic.createdAt.toISOString(),
      activeDevice,
      recentHistory
    }
  })

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role
    },
    licenses: mappedLicenses,
    orders: orders.map((o) => ({
      id: o.id,
      licenseId: o.licenseId,
      orderType: o.orderType,
      amountCents: o.amountCents,
      currency: o.currency,
      status: o.status,
      invoicePdfUrl: o.invoicePdfUrl,
      createdAt: o.createdAt.toISOString()
    })),
    releases: releases.map((r) => ({
      version: r.version,
      publishedAt: r.publishedAt.toISOString()
    }))
  }
}

export async function updateBoundDeviceLabel(params: {
  userId: string
  licenseId: string
  deviceLabel: string
}): Promise<{ ok: true }> {
  const db = getDb()
  const [license] = await db
    .select()
    .from(licensesTable)
    .where(and(eq(licensesTable.id, params.licenseId), eq(licensesTable.userId, params.userId)))
    .limit(1)

  if (!license) {
    throw new LicenseApiError(404, 'LICENSE_NOT_FOUND', 'License not found.')
  }

  const trimmed = params.deviceLabel.trim().slice(0, 80)
  const updated = await db
    .update(licenseActivationsTable)
    .set({ deviceLabel: trimmed || null })
    .where(
      and(
        eq(licenseActivationsTable.licenseId, license.id),
        eq(licenseActivationsTable.isActive, true)
      )
    )
    .returning({ id: licenseActivationsTable.id })

  if (updated.length === 0) {
    throw new LicenseApiError(404, 'NO_ACTIVE_DEVICE', 'No active device is bound to this license.')
  }

  return { ok: true }
}

/**
 * Forces unbinding of the 1/1 active device seat from the Customer Portal.
 * Rate-limited to `PORTAL_MAX_ANNUAL_UNBINDS` (default 3) per calendar year per license.
 */
export async function forceUnbindDeviceFromPortal(params: {
  userId: string
  licenseId: string
  ip?: string
}): Promise<{ remainingAnnualUnbinds: number }> {
  const db = getDb()
  const now = new Date()
  const currentYear = now.getUTCFullYear()
  const maxAnnual = getMaxAnnualPortalUnbinds()

  return await db.transaction(async (tx) => {
    const [license] = await tx
      .select()
      .from(licensesTable)
      .where(and(eq(licensesTable.id, params.licenseId), eq(licensesTable.userId, params.userId)))
      .limit(1)

    if (!license) {
      throw new LicenseApiError(404, 'LICENSE_NOT_FOUND', 'License not found.')
    }

    const [activeSeat] = await tx
      .select()
      .from(licenseActivationsTable)
      .where(
        and(
          eq(licenseActivationsTable.licenseId, license.id),
          eq(licenseActivationsTable.isActive, true)
        )
      )
      .limit(1)

    if (!activeSeat) {
      throw new LicenseApiError(
        400,
        'NO_ACTIVE_DEVICE',
        'This license currently has no bound device to unbind.'
      )
    }

    const usedThisYear =
      license.manualUnbindsResetYear === currentYear ? license.manualUnbindsYear : 0

    if (usedThisYear >= maxAnnual) {
      throw new LicenseApiError(
        429,
        'ANNUAL_UNBIND_LIMIT_REACHED',
        `You have reached the annual web force-unbind limit (${maxAnnual}/${maxAnnual} for ${currentYear}). Please deactivate directly inside Thread EI on your old machine or contact support to reset your unbind counter.`
      )
    }

    await tx
      .update(licenseActivationsTable)
      .set({
        isActive: false,
        deactivatedAt: now,
        deactivatedSource: 'portal_force'
      })
      .where(eq(licenseActivationsTable.id, activeSeat.id))

    const nextUsed = usedThisYear + 1
    await tx
      .update(licensesTable)
      .set({
        manualUnbindsYear: nextUsed,
        manualUnbindsResetYear: currentYear,
        updatedAt: now
      })
      .where(eq(licensesTable.id, license.id))

    await tx.insert(licenseAuditLogsTable).values({
      licenseId: license.id,
      actorType: 'customer_portal',
      actorId: params.userId,
      action: 'force_unbound',
      metadata: {
        machineId: activeSeat.machineId,
        machineIdShort: activeSeat.machineIdShort,
        usedAnnualUnbinds: nextUsed,
        year: currentYear,
        ip: params.ip ?? null
      }
    })

    return {
      remainingAnnualUnbinds: Math.max(0, maxAnnual - nextUsed)
    }
  })
}

/**
 * Binds the 1/1 seat to an air-gapped machineId and signs an offline `SLACKEI1.` token.
 */
export async function issueOfflineTokenFromPortal(params: {
  userId: string
  licenseId: string
  machineId: string
  appVersion: string
  deviceLabel?: string
  ip?: string
}): Promise<{
  token: string
  machineIdShort: string
  edition: PaidEdition
  updatesUntil: string
}> {
  const db = getDb()
  const machineId = params.machineId.trim().toLowerCase()
  const appVersion = params.appVersion.trim()
  const deviceLabel = params.deviceLabel?.trim().slice(0, 80) || null

  const rows = await db
    .select({
      license: licensesTable,
      user: usersTable
    })
    .from(licensesTable)
    .innerJoin(usersTable, eq(licensesTable.userId, usersTable.id))
    .where(and(eq(licensesTable.id, params.licenseId), eq(licensesTable.userId, params.userId)))
    .limit(1)

  if (rows.length === 0) {
    throw new LicenseApiError(404, 'LICENSE_NOT_FOUND', 'License not found.')
  }

  const { license, user } = rows[0]

  if (license.status !== 'active') {
    throw new LicenseApiError(
      403,
      'LICENSE_INACTIVE',
      `Cannot issue an offline certificate while license status is "${license.status}".`
    )
  }

  // Enforce 1-year free updates window against app_releases
  const [release] = await db
    .select()
    .from(appReleasesTable)
    .where(eq(appReleasesTable.version, appVersion))
    .limit(1)

  const releaseDate = release ? release.publishedAt : new Date()
  if (releaseDate.getTime() > license.updatesUntil.getTime()) {
    const endDate = license.updatesUntil.toISOString().slice(0, 10)
    throw new LicenseApiError(
      403,
      'UPDATES_WINDOW_EXPIRED',
      `Your 1-year updates window ended on ${endDate}. Renew your updates package to generate an offline certificate for v${appVersion}.`
    )
  }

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

    const sameDevice = activeSeats.find((s) => s.machineId.toLowerCase() === machineId)
    if (sameDevice) {
      await tx
        .update(licenseActivationsTable)
        .set({
          lastSeenAt: now,
          appVersion,
          activationMode: 'offline_token',
          ...(deviceLabel ? { deviceLabel } : {})
        })
        .where(eq(licenseActivationsTable.id, sameDevice.id))
    } else if (activeSeats.length >= license.maxSeats) {
      const bound = activeSeats[0]
      throw new LicenseApiError(
        409,
        'DEVICE_LIMIT_REACHED',
        `This license is currently bound to another device (${bound.machineIdShort}). Unbind that device first before issuing an offline certificate for a new computer.`
      )
    } else {
      try {
        await tx.insert(licenseActivationsTable).values({
          licenseId: license.id,
          machineId,
          machineIdShort: shortMid,
          deviceLabel,
          platform: 'air-gapped',
          appVersion,
          activationMode: 'offline_token',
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
            'Another device just claimed this seat. Please refresh and unbind the active device first.'
          )
        }
        throw error
      }
    }

    await tx.insert(licenseAuditLogsTable).values({
      licenseId: license.id,
      actorType: 'customer_portal',
      actorId: params.userId,
      action: 'offline_signed',
      metadata: {
        machineIdShort: shortMid,
        appVersion,
        deviceLabel,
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
    expiresAt: null,
    updatesUntil: license.updatesUntil.toISOString()
  })

  return {
    token: encodeOfflineLicenseToken(certificate),
    machineIdShort: shortMid,
    edition: license.edition,
    updatesUntil: license.updatesUntil.toISOString()
  }
}
