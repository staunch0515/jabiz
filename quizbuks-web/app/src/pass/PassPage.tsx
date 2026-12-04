import { Button, PageState } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../frame/EmptyState'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import { navigate } from '../qb/router'
import { notStaff, readStaffOf, STAFF_QUERY } from '../staff/api'
import { deskPath, StaffDesk } from '../staff/StaffDeskPage'
import './messages'

/**
 * The page a taker's pass opens (`/pass/<key>`, Q89c; Q121e ㊱b): at a staff member's phone, the counter itself at
 * "查领奖码" with the pass read; leaving it (another pass, the next Taker) goes on at the desk. Anybody else is told it
 * is a Taker's pass for the counter. Opening it does nothing; only the button hands the prize over.
 */
export function PassPage({ passKey }: { passKey: string }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const place = useQuery({ queryKey: STAFF_QUERY, queryFn: readStaffOf })
  if (place.isPending) {
    return <Loading className="gap-3"><Bone.Bar width={60} title /><Bone.Bar width={40} /></Loading>
  }
  if (place.isError && !notStaff(place.error)) {
    return <PageState kind="error" description={problemText(place.error)}
      action={<Button variant="outline" onClick={() => void place.refetch()}>{tQb('retry')}</Button>} />
  }
  if (!place.data) {
    return <EmptyState titleAs="h1" title={t('pass.counter.notStaffTitle')}
      description={t('pass.counter.notStaff')} data-testid="pass-not-staff" />
  }
  return (
    <div data-testid="pass-page">
      <StaffDesk initialRead={{ scannedPass: passKey }}
        onReadCleared={() => navigate(deskPath('look'), { replace: true })} />
    </div>
  )
}
