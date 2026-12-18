import { sql } from 'drizzle-orm'
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from 'drizzle-orm/pg-core'

export type UserRole = 'customer' | 'admin'
export type PaidEdition = 'basic' | 'pro'
export type LicenseStatus = 'active' | 'revoked' | 'suspended'
export type ActivationMode = 'online' | 'offline_token'
export type DeactivatedSource = 'client' | 'portal_force' | 'admin'
export type OrderType = 'new_basic' | 'new_pro' | 'upgrade_pro' | 'renew_updates'
export type OrderStatus = 'paid' | 'refunded' | 'disputed'
export type AuditActorType = 'system_webhook' | 'client_api' | 'customer_portal' | 'admin'
export type AuditAction =
  | 'issued'
  | 'activated'
  | 'deactivated'
  | 'force_unbound'
  | 'offline_signed'
  | 'upgraded'
  | 'renewed'
  | 'revoked'
  | 'suspended'
  | 'restored'

export const usersTable = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name'),
  stripeCustomerId: text('stripe_customer_id').unique(),
  role: text('role').$type<UserRole>().notNull().default('customer'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
})

export const licensesTable = pgTable(
  'licenses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => usersTable.id, { onDelete: 'cascade' }),
    licenseKey: text('license_key').notNull().unique(),
    keyHash: text('key_hash').notNull().unique(),
    edition: text('edition').$type<PaidEdition>().notNull(),
    status: text('status').$type<LicenseStatus>().notNull().default('active'),
    maxSeats: integer('max_seats').notNull().default(1),
    updatesUntil: timestamp('updates_until', { withTimezone: true }).notNull(),
    manualUnbindsYear: integer('manual_unbinds_year').notNull().default(0),
    manualUnbindsResetYear: integer('manual_unbinds_reset_year')
      .notNull()
      .default(sql`EXTRACT(YEAR FROM NOW())::int`),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index('idx_licenses_user_id').on(table.userId)]
)

export const licenseActivationsTable = pgTable(
  'license_activations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    licenseId: uuid('license_id')
      .notNull()
      .references(() => licensesTable.id, { onDelete: 'cascade' }),
    machineId: text('machine_id').notNull(),
    machineIdShort: text('machine_id_short').notNull(),
    deviceLabel: text('device_label'),
    platform: text('platform'),
    appVersion: text('app_version'),
    activationMode: text('activation_mode').$type<ActivationMode>().notNull().default('online'),
    isActive: boolean('is_active').notNull().default(true),
    activatedAt: timestamp('activated_at', { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    deactivatedSource: text('deactivated_source').$type<DeactivatedSource>()
  },
  (table) => [
    // Database-level enforcement: strictly 1 active device seat per License Key
    uniqueIndex('uniq_active_seat_per_license')
      .on(table.licenseId)
      .where(sql`${table.isActive} = true`),
    index('idx_activations_license_machine').on(table.licenseId, table.machineId)
  ]
)

export const ordersTable = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => usersTable.id, { onDelete: 'cascade' }),
    licenseId: uuid('license_id').references(() => licensesTable.id, { onDelete: 'set null' }),
    stripeCheckoutSessionId: text('stripe_checkout_session_id').unique(),
    stripePaymentIntentId: text('stripe_payment_intent_id').unique(),
    stripeEventId: text('stripe_event_id').unique(),
    orderType: text('order_type').$type<OrderType>().notNull(),
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull().default('usd'),
    status: text('status').$type<OrderStatus>().notNull().default('paid'),
    invoicePdfUrl: text('invoice_pdf_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index('idx_orders_user_id').on(table.userId),
    index('idx_orders_license_id').on(table.licenseId)
  ]
)

export const appReleasesTable = pgTable('app_releases', {
  version: text('version').primaryKey(),
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
  minRequiredEdition: text('min_required_edition'),
  releaseNotes: text('release_notes')
})

export const licenseAuditLogsTable = pgTable(
  'license_audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    licenseId: uuid('license_id')
      .notNull()
      .references(() => licensesTable.id, { onDelete: 'cascade' }),
    actorType: text('actor_type').$type<AuditActorType>().notNull(),
    actorId: text('actor_id'),
    action: text('action').$type<AuditAction>().notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index('idx_audit_logs_license_id').on(table.licenseId)]
)

export const authTokensTable = pgTable(
  'auth_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull(),
    codeHash: text('code_hash').notNull(),
    magicTokenHash: text('magic_token_hash').notNull().unique(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index('idx_auth_tokens_email').on(table.email)]
)

export const authSessionsTable = pgTable(
  'auth_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => usersTable.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    userAgent: text('user_agent'),
    ip: text('ip'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index('idx_auth_sessions_user_id').on(table.userId)]
)

export type UserRecord = typeof usersTable.$inferSelect
export type LicenseRecord = typeof licensesTable.$inferSelect
export type LicenseActivationRecord = typeof licenseActivationsTable.$inferSelect
export type OrderRecord = typeof ordersTable.$inferSelect
export type AppReleaseRecord = typeof appReleasesTable.$inferSelect
