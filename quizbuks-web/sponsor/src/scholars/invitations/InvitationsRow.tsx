import { useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { readInvitationSummary } from '../../publishing/api'
import { spaLink } from '../../shell/links'
import { invitationsPath } from '../../shell/paths'
import { INVITE_ID } from './ids'
import { invitationSummaryQuery } from './api'
import './messages'

/**
 * On an invited publication's page (Q119c's audience section): one full-width row "邀请名单 · N 人" that opens its list
 * on the Takers' invitation lists (Q119e, board S19b).
 */
export function InvitationsRow({ publicationId }: { publicationId: string }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const summary = useQuery({ queryKey: invitationSummaryQuery(publicationId),
    queryFn: () => readInvitationSummary(publicationId) })
  return spaLink(invitationsPath(publicationId), {
    'data-testid': INVITE_ID.publicationRow,
    'data-count': summary.data?.total,
    className: 'bg-card hover:bg-accent/40 focus-visible:ring-ring flex items-center gap-3 rounded-xl border '
      + 'px-[18px] py-3.5 font-semibold outline-none focus-visible:ring-2',
    children: <>
      <span className="flex-1">
        {t('invitationsPage.row', { people: (summary.data?.total ?? 0).toLocaleString(i18n.language) })}
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground size-4" />
    </>,
  })
}
