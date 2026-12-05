import { Skeleton } from '@jabiz/ui'
import { BasicsPage } from '../profile/BasicsPage'
import { useMySponsor } from '../profile/api'
import { profilePath } from '../profile/paths'
import { Redirect } from '../qb/router'

/**
 * `/company/basics` (Q119g): the onboarding application of a Sponsor not yet approved (the start leads them here);
 * once approved, the name, logo and introduction are edited on the public page (board S33), where this leads.
 */
export function BasicsRoute() {
  const sponsor = useMySponsor()
  if (sponsor.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" data-testid="basics-loading">
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }
  if (sponsor.data?.reviewStatus === 'APPROVED') return <Redirect to={profilePath('page')} />
  return <BasicsPage />
}
