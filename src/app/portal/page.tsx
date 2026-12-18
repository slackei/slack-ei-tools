import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/session'
import { getCustomerPortalSummary } from '@/lib/license/portal'
import { PortalHeader } from '@/components/portal-header'
import { PortalLicensesClient } from '@/components/portal-licenses-client'

export const dynamic = 'force-dynamic'

export default async function CustomerPortalPage() {
  const user = await getCurrentUser()
  if (!user) {
    redirect('/portal/login')
  }

  const summary = await getCustomerPortalSummary(user.id)

  return (
    <div>
      <PortalHeader email={summary.user.email} role={summary.user.role} />
      <PortalLicensesClient initialData={summary} />
    </div>
  )
}
