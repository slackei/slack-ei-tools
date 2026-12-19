import crypto from 'crypto'
import type { PaidEdition } from '@/db/schema'

export interface LicenseCertificatePayload {
  version: 1
  licenseId: string
  edition: PaidEdition
  email?: string
  customerName?: string
  machineId: string
  issuedAt: string
  expiresAt: string | null
  updatesUntil?: string | null
}

export interface SignedLicenseCertificate {
  payload: LicenseCertificatePayload
  /** Base64-encoded Ed25519 signature over canonical JSON payload */
  signature: string
}

const OFFLINE_TOKEN_PREFIX = 'THREADEI1.'
const KEY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'

/**
 * Deterministic JSON serialization — MUST remain byte-for-byte identical
 * to `canonicalizeCertificatePayload` in `slack-ei-electron/src/main/license/licenseVerifier.ts`.
 */
export function canonicalizeCertificatePayload(payload: LicenseCertificatePayload): string {
  const ordered: LicenseCertificatePayload = {
    version: payload.version,
    licenseId: payload.licenseId,
    edition: payload.edition,
    ...(payload.email !== undefined ? { email: payload.email } : {}),
    ...(payload.customerName !== undefined ? { customerName: payload.customerName } : {}),
    machineId: payload.machineId,
    issuedAt: payload.issuedAt,
    expiresAt: payload.expiresAt,
    ...(payload.updatesUntil !== undefined ? { updatesUntil: payload.updatesUntil } : {})
  }
  return JSON.stringify(ordered)
}

function getPrivateKeyPem(): string {
  const raw = process.env.LICENSE_ED25519_PRIVATE_KEY_PEM?.trim()
  if (!raw) {
    throw new Error(
      'LICENSE_ED25519_PRIVATE_KEY_PEM is not configured. Run `npm run keys:generate` to create a keypair.'
    )
  }

  // Strip accidental outer straight or curly quotes from dashboard copy-paste
  const unquoted = raw.replace(/^["“”'\s]+|["“”'\s]+$/g, '')
  const normalized = unquoted.replace(/\\n/g, '\n').trim()

  if (normalized.includes('BEGIN PRIVATE KEY')) {
    return normalized
  }

  // Support raw base64 PKCS8 DER key body pasted without PEM headers
  const base64Body = normalized.replace(/[^A-Za-z0-9+/=]/g, '')
  return `-----BEGIN PRIVATE KEY-----\n${base64Body}\n-----END PRIVATE KEY-----`
}

export function signLicenseCertificate(
  payload: LicenseCertificatePayload
): SignedLicenseCertificate {
  const privateKey = crypto.createPrivateKey(getPrivateKeyPem())
  const canonical = canonicalizeCertificatePayload(payload)
  const signatureBytes = crypto.sign(null, Buffer.from(canonical, 'utf8'), privateKey)
  return {
    payload,
    signature: signatureBytes.toString('base64')
  }
}

export function encodeOfflineLicenseToken(certificate: SignedLicenseCertificate): string {
  const canonical = canonicalizeCertificatePayload(certificate.payload)
  const payloadB64Url = Buffer.from(canonical, 'utf8').toString('base64url')
  const sigB64Url = Buffer.from(certificate.signature, 'base64').toString('base64url')
  return `${OFFLINE_TOKEN_PREFIX}${payloadB64Url}.${sigB64Url}`
}

export function normalizeLicenseKey(raw: string): string {
  return raw.trim().toUpperCase()
}

export function hashLicenseKey(licenseKey: string): string {
  return crypto.createHash('sha256').update(normalizeLicenseKey(licenseKey)).digest('hex')
}

function randomSegment(length: number): string {
  const bytes = crypto.randomBytes(length)
  let out = ''
  for (let i = 0; i < length; i++) {
    out += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length]
  }
  return out
}

/**
 * Generates an unambiguous human-readable License Key:
 * e.g., TEI-PRO-8F3K-92MA-7Q1X or TEI-BASIC-4H9P-2X7M-K3W8
 */
export function generateLicenseKey(edition: PaidEdition): string {
  const prefix = edition === 'pro' ? 'TEI-PRO' : 'TEI-BASIC'
  return `${prefix}-${randomSegment(4)}-${randomSegment(4)}-${randomSegment(4)}`
}

export function formatShortMachineId(machineId: string): string {
  const trimmed = machineId.trim()
  if (trimmed.length < 14) return trimmed.toUpperCase()
  return `${trimmed.slice(0, 8).toUpperCase()}-${trimmed.slice(-6).toUpperCase()}`
}
