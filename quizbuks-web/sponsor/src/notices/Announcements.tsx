import { i18n } from '@jabiz/client'
import { Badge, Button, MarkdownView, PageState } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ASSETS_PATH } from '../assets/api'
import { dayTime } from '../scholars/notices/format'
import { openHelp } from '../help/HelpPanel'
import '../help/messages'
import { SPONSOR } from '../messages'
import { pickText } from '../qb/legal'
import { QB } from '../qb/messages'
import { PLATFORM_ORIGINAL } from '../qb/text'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { CASH_REWARDS_PATH, REDEEM_PATH } from '../shell/paths'
import { VERIFICATION_PATH } from '../verification/api'
import { ANNOUNCEMENTS_QUERY, markAnnouncementRead, readAnnouncements, type Announcement } from './api'
import './messages'
import { Loading, RowsPlaceholder } from '../shell/Placeholder'

function AnnouncementItem({ item }: { item: Announcement }) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const read = useMutation({
    mutationFn: () => markAnnouncementRead(item.itemId, item.itemKind),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ANNOUNCEMENTS_QUERY }),
  })
  // The platform's announcements and messages: in the interface language, else as the platform wrote them.
  const title = pickText(item.title, i18n.language, PLATFORM_ORIGINAL)
  const body = pickText(item.body, i18n.language, PLATFORM_ORIGINAL)
  const panel = `announcement-${item.itemId}`
  return (
    <li className="bg-card rounded-xl border p-3" data-testid="announcement" data-unread={item.unread} data-kind={item.itemKind}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={item.unread ? 'font-semibold' : 'font-medium'} lang={title.lang}>{title.text}</span>
        {item.unread && <Badge className="rounded-full">{t('notices.inbox.unread')}</Badge>}
        <span className="text-muted-foreground text-xs">{dayTime(item.at, i18n.language)}</span>
        <Button size="sm" variant="outline" className="ml-auto rounded-full" aria-expanded={open} aria-controls={panel}
          data-testid="announcement-open" onClick={() => {
            setOpen(!open)
            if (!open && !item.readAt && !read.isPending) read.mutate()
          }}>
          {open ? t('notices.inbox.close') : t('notices.inbox.open')}
        </Button>
      </div>
      {open && (
        <div id={panel} className="mt-2 flex flex-col gap-1">
          {item.markdown ? <MarkdownView text={body.text} lang={body.lang} />
            : <p className="whitespace-pre-line text-sm" lang={body.lang}>{body.text}</p>}
          {item.action === 'HELP' && item.actionId && (
            <Button type="button" variant="link" className="h-auto w-fit p-0 text-sm" data-testid="announcement-help"
              onClick={() => openHelp(item.actionId)}>{t('helpPanel.openThread')}</Button>
          )}
          {item.action && item.action !== 'HELP' && (
            <Link to={item.action === 'CASH' ? CASH_REWARDS_PATH : item.action === 'ASSETS' ? ASSETS_PATH
              : item.action === 'VERIFICATION' ? VERIFICATION_PATH : REDEEM_PATH}
              className="text-primary w-fit text-sm underline underline-offset-4" data-testid="announcement-action">
              {t(item.action === 'CASH' ? 'notices.inbox.openCash'
                : item.action === 'ASSETS' ? 'notices.inbox.openAssets'
                  : item.action === 'VERIFICATION' ? 'notices.inbox.openVerification' : 'notices.inbox.openRedeem')}
            </Link>
          )}
          {item.expiresAt && (
            <p className="text-muted-foreground text-xs">{t('notices.inbox.until', {
              time: dayTime(item.expiresAt, i18n.language) })}</p>
          )}
        </div>
      )}
    </li>
  )
}

/** QuizBuks's announcements and messages to the Sponsor: the page "Platform messages" under the name (S1, D0). */
export function Announcements() {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const items = useQuery({ queryKey: ANNOUNCEMENTS_QUERY, queryFn: readAnnouncements })
  if (items.isPending) {
    return <Loading data-testid="announcements-placeholder"><RowsPlaceholder rows={3} end /></Loading>
  }
  if (items.isError) {
    return <PageState kind="error" description={problemText(items.error)}
      action={<Button variant="outline" className="rounded-full" onClick={() => void items.refetch()}>{tQb('retry')}</Button>} />
  }
  if (items.data.length === 0) return <PageState kind="empty" title={t('notices.inbox.empty')} />
  return (
    <ul className="flex flex-col gap-2" data-testid="announcements">
      {items.data.map((item) => <AnnouncementItem key={item.itemId} item={item} />)}
    </ul>
  )
}
