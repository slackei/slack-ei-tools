import * as React from 'react'
import { redirect } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { getEnabledOAuthProviders } from '@/lib/auth/oauth'
import { getCurrentUser } from '@/lib/auth/session'
import { PortalLoginForm } from '@/components/portal-login-form'

export const dynamic = 'force-dynamic'

export default async function PortalLoginPage() {
  const user = await getCurrentUser()
  if (user) {
    redirect('/portal')
  }

  const enabledProviders = getEnabledOAuthProviders()

  return (
    <React.Suspense
      fallback={
        <div className="flex items-center justify-center py-20 text-xs text-(--fg-muted)">
          <Loader2 className="mr-2 size-4 animate-spin" />
          Loading sign-in...
        </div>
      }
    >
      <PortalLoginForm enabledProviders={enabledProviders} />
    </React.Suspense>
  )
}
