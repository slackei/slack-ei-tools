import { requireAdminPageUser } from '@/lib/auth/admin'
import { listAppReleasesAdmin } from '@/lib/license/admin'
import { AdminHeader } from '@/components/admin-header'
import { AdminReleasesClient } from '@/components/admin-releases-client'

export const dynamic = 'force-dynamic'

export default async function AdminReleasesPage() {
  const admin = await requireAdminPageUser()
  const releases = await listAppReleasesAdmin()

  return (
    <div>
      <AdminHeader email={admin.email} />
      <AdminReleasesClient initialReleases={releases} />
    </div>
  )
}
