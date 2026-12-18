# `slack-ei-tools`

Web storefront, **Stripe Checkout** fulfillment, **Ed25519 License Signing API**, **Customer Portal (`/portal`)**, and **Internal Admin Backoffice (`/admin`)** for **Slack EI**.

Built with **Next.js (App Router) + TypeScript + Drizzle ORM + PostgreSQL + Stripe + Resend + Tailwind CSS v4**.

---

## Included (Phase 1 + Phase 2 + Phase 3 — Complete)

- **PostgreSQL Schema ([src/db/schema.ts](./src/db/schema.ts))**: `users`, `licenses`, `license_activations` (with PostgreSQL partial unique index enforcing strictly 1 active device seat per license), `orders`, `app_releases`, `license_audit_logs`, `auth_tokens`, and `auth_sessions`.
- **Ed25519 Certificate Signer ([src/lib/license/crypto.ts](./src/lib/license/crypto.ts))**: Byte-for-byte compatible with `slack-ei-electron`'s `licenseVerifier.ts` (`canonicalizeCertificatePayload` + `SLACKEI1.` offline token format).
- **Stripe One-Time Checkout & Webhook**:
  - `POST /api/checkout/create` — creates Stripe Checkout (`mode: 'payment'`, automatic invoices, promo codes).
  - `POST /api/webhooks/stripe` — verifies `stripe-signature`, idempotently fulfills `checkout.session.completed`, emails license key via Resend, and handles `charge.refunded` / `charge.dispute.created` auto-revocation.
  - `GET /api/checkout/session` — serves `/checkout/success` with race-free fallback fulfillment.
- **Desktop License API**:
  - `POST /api/v1/license/activate` — validates license status, enforces `app_releases.published_at <= license.updates_until`, binds 1/1 seat, returns Ed25519-signed `LicenseCertificate` (`expiresAt: null`).
  - `POST /api/v1/license/deactivate` — cleanly releases the active device seat.
- **Passwordless Auth & Customer Portal (`/portal`, `/portal/login`, `/portal/billing`)**:
  - Email 6-digit OTP + one-click Magic Link (`/api/auth/request-otp`, `/api/auth/verify-otp`, `/api/auth/magic`), plus optional Google & GitHub OAuth with verified-email auto-merging (`/api/auth/oauth/[provider]`).
  - My Licenses dashboard with masked/copyable keys, `slackei://activate` one-click wakeup, 1/1 device binding management, inline device rename, annual force-unbind rate limit (`PORTAL_MAX_ANNUAL_UNBINDS=3`), air-gapped `SLACKEI1.` offline certificate generator, in-place **Basic → Pro** upgrade checkout, **+1Y Updates** renewal checkout, and Stripe Invoice downloads.
- **Internal Admin Backoffice (`/admin`, `/admin/licenses`, `/admin/releases`)**:
  - Protected by `user.role === 'admin'` + `ADMIN_EMAILS` whitelist defense-in-depth.
  - Overview KPI dashboard (paid revenue, Basic/Pro split, Pro upgrades, 7-day online/offline activations, recent audit logs).
  - Global license/customer/machine/Stripe ID search, manual license issuance (enterprise PO / gifts), one-click admin seat unbind, annual unbind quota reset, `+1Y` update extension, edition switch, revoke/restore, and full audit log inspection.
  - Desktop `app_releases` manager + CI Bearer-token API (`POST /api/admin/releases` with `ADMIN_RELEASE_CI_TOKEN`).

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Generate a matching Ed25519 keypair (Server private key + Desktop public key)
npm run keys:generate

# 3. Configure environment variables
cp .env.example .env.local
# Fill DATABASE_URL, LICENSE_ED25519_PRIVATE_KEY_PEM, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_*

# 4. Push Drizzle schema to PostgreSQL & seed initial 1.0.0 release
npm run db:push
npm run db:seed

# 5. Start local dev server
npm run dev

# 6. Forward Stripe webhooks locally (optional)
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

### Connecting `slack-ei-electron` Locally

Run the desktop app against your local `slack-ei-tools` instance:

```bash
export SLACK_EI_WEB_URL="http://localhost:3000"
export SLACK_EI_LICENSE_API_URL="http://localhost:3000/api/v1/license"
export SLACK_EI_LICENSE_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----"
npm run dev
```
