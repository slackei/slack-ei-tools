import { Resend } from 'resend'
import type { OrderType, PaidEdition } from '@/db/schema'
import { getAppBaseUrl } from './stripe'

function getResendClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  if (!apiKey) return null
  return new Resend(apiKey)
}

export async function sendLicenseFulfillmentEmail(params: {
  to: string
  customerName?: string | null
  edition: PaidEdition
  licenseKey: string
  updatesUntil: Date
  orderType: OrderType
  invoicePdfUrl?: string | null
}): Promise<void> {
  const baseUrl = getAppBaseUrl()
  const portalUrl = `${baseUrl}/portal`
  const deepLinkUrl = `threadei://activate?key=${encodeURIComponent(params.licenseKey)}`
  const editionLabel = params.edition === 'pro' ? 'Pro' : 'Basic'
  const updatesDateStr = params.updatesUntil.toISOString().slice(0, 10)

  const subjectMap: Record<OrderType, string> = {
    new_basic: 'Your Thread EI Basic License Key',
    new_pro: 'Your Thread EI Pro License Key',
    upgrade_pro: 'Your Thread EI License Has Been Upgraded to Pro',
    renew_updates: `Your Thread EI ${editionLabel} 1-Year Updates Package Is Active`
  }

  const subject = subjectMap[params.orderType]
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; color: #111827; line-height: 1.6;">
      <h2 style="margin-bottom: 8px;">Thank you for choosing Thread EI ${editionLabel}!</h2>
      <p style="color: #4b5563; margin-top: 0;">
        ${params.customerName ? `Hi ${params.customerName},` : 'Hello,'} your license is ready to use immediately.
      </p>

      <div style="background: #f3f4f6; border: 1px solid #e5e7eb; border-radius: 10px; padding: 16px; margin: 20px 0;">
        <div style="font-size: 12px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em;">License Key</div>
        <div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 18px; font-weight: 700; margin-top: 4px; color: #111827;">
          ${params.licenseKey}
        </div>
        <div style="font-size: 12px; color: #6b7280; margin-top: 8px;">
          Edition: <strong>${editionLabel}</strong> (Perpetual) · Free updates until <strong>${updatesDateStr}</strong> · 1 active device seat
        </div>
      </div>

      <p>
        <a href="${deepLinkUrl}" style="display: inline-block; background: #5b3ba6; color: #ffffff; text-decoration: none; font-weight: 600; padding: 10px 18px; border-radius: 8px;">
          Open Thread EI &amp; Activate
        </a>
        &nbsp;&nbsp;
        <a href="${portalUrl}" style="display: inline-block; border: 1px solid #d1d5db; color: #111827; text-decoration: none; font-weight: 500; padding: 10px 16px; border-radius: 8px;">
          Customer Portal
        </a>
      </p>

      ${
        params.invoicePdfUrl
          ? `<p style="font-size: 13px; color: #4b5563;">Need an invoice or receipt? <a href="${params.invoicePdfUrl}">View Stripe Invoice</a>.</p>`
          : ''
      }

      <p style="font-size: 12px; color: #6b7280; margin-top: 24px;">
        Tip: You can also copy and paste your License Key directly inside Thread EI → Configuration → Plan &amp; License.
        To manage device bindings or generate an offline certificate for air-gapped machines, sign in anytime at <a href="${portalUrl}">${portalUrl}</a> using this email address.
      </p>
    </div>
  `.trim()

  const resend = getResendClient()
  if (!resend) {
    console.info('[Email Preview - RESEND_API_KEY not set]', {
      to: params.to,
      subject,
      licenseKey: params.licenseKey,
      deepLinkUrl,
      portalUrl
    })
    return
  }

  const from = process.env.EMAIL_FROM?.trim() || 'Thread EI <licenses@threadei.com>'
  const { error } = await resend.emails.send({
    from,
    to: params.to,
    subject,
    html
  })
  if (error) {
    throw new Error(`Resend failed to send license email (${error.name}): ${error.message}`)
  }
}

export async function sendLoginOtpEmail(params: {
  to: string
  otpCode: string
  magicLinkUrl: string
}): Promise<void> {
  const subject = `${params.otpCode} is your Thread EI Portal login code`
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; color: #111827; line-height: 1.6;">
      <h2 style="margin-bottom: 8px;">Sign in to Thread EI Customer Portal</h2>
      <p style="color: #4b5563; margin-top: 0;">
        Enter the 6-digit verification code below or click the magic link. Both expire in 15 minutes.
      </p>

      <div style="background: #f3f4f6; border: 1px solid #e5e7eb; border-radius: 10px; padding: 18px; text-align: center; margin: 20px 0;">
        <div style="font-size: 11px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.08em;">One-Time Code</div>
        <div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 28px; font-weight: 700; letter-spacing: 0.25em; margin-top: 6px; color: #111827;">
          ${params.otpCode}
        </div>
      </div>

      <p style="text-align: center;">
        <a href="${params.magicLinkUrl}" style="display: inline-block; background: #5b3ba6; color: #ffffff; text-decoration: none; font-weight: 600; padding: 10px 20px; border-radius: 8px;">
          Sign In Instantly via Magic Link
        </a>
      </p>

      <p style="font-size: 12px; color: #6b7280; margin-top: 24px;">
        If you didn't request this sign-in email, you can safely ignore it.
      </p>
    </div>
  `.trim()

  const resend = getResendClient()
  if (!resend) {
    console.info('[Portal Login OTP Preview - RESEND_API_KEY not set]', {
      to: params.to,
      otpCode: params.otpCode,
      magicLinkUrl: params.magicLinkUrl
    })
    return
  }

  const from = process.env.EMAIL_FROM?.trim() || 'Thread EI <licenses@threadei.com>'
  const { error } = await resend.emails.send({
    from,
    to: params.to,
    subject,
    html
  })
  if (error) {
    throw new Error(`Resend failed to send OTP email (${error.name}): ${error.message}`)
  }
}
