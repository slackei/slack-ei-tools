import { requireAdminPageUser } from '@/lib/auth/admin'
import { searchAdminLicenses } from '@/lib/license/admin'
import { AdminHeader } from '@/components/admin-header'
import { AdminLicensesClient } from '@/components/admin-licenses-client'

export const dynamic = 'force-dynamic'

export default async function AdminLicensesPage() {
  const admin = await requireAdminPageUser()
  const licenses = await searchAdminLicenses('')

  return (
    <div>
      <AdminHeader email={admin.email} />
      <AdminLicensesClient initialLicenses={licenses} />
    </div>
  )
}
