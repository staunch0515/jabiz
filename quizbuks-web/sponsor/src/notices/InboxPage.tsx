import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { AreaPageHeader } from '../shell/AreaPageHeader'
import { Announcements } from './Announcements'

/**
 * "Platform messages", first under the Sponsor's name (S1, board D0): the platform's announcements and its messages
 * to the Sponsor (`qb.sponsor.inbox`), as the inbox tab of the notices shows them. Its own page (D14) is S10's.
 */
export function InboxPage() {
  const { t } = useTranslation(SPONSOR)
  return (
    <section className="flex flex-col gap-4" data-testid="inbox-page">
      <AreaPageHeader title={t('shell.inbox.title')} description={t('shell.inbox.intro')} />
      <Announcements />
    </section>
  )
}
