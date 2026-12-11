import { Avatar, AvatarFallback, Button, cn, Skeleton } from '@jabiz/ui'
import { useTranslation } from 'react-i18next'
import { initialBackground } from '../../qb/avatarColour'
import { conversationPath, CONVERSATIONS_PATH, type ConversationRow, type ConversationStatus } from '../../conversations/api'
import { SPONSOR } from '../../messages'
import { spaLink } from '../../shell/links'
import { initialOf } from '../../shell/SponsorMenu'
import { publicationLine, when } from './format'
import { CONV_IDS } from './ids'
import './messages'

/** The search that keeps the closed filter while going from row to row. */
export const CLOSED_SEARCH = '?status=closed'

const PILL = 'focus-visible:ring-ring flex h-8 items-center rounded-full px-3 text-[13px] outline-none focus-visible:ring-2'

/**
 * The left column of board S18: the filters "进行中 N" and "已关闭" (links, so that each has its address), then a row
 * per conversation: the initial, the name and the time, the publication, the last message ("你：" before one's own),
 * an unread one's name heavier (800 against 600; the message stays regular, as the board draws it). A row leads to the conversation's own address.
 */
export function ThreadList({ status, openCount, rows, loading, failed, onRetry, selected, now }: {
  status: ConversationStatus
  openCount: number | undefined
  rows: ConversationRow[] | undefined
  loading: boolean
  failed: boolean
  onRetry: () => void
  selected: string | null
  now: Date
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const search = status === 'CLOSED' ? CLOSED_SEARCH : ''
  const filter = (key: ConversationStatus, label: string, testId: string) => {
    const current = key === status
    return spaLink(CONVERSATIONS_PATH + (key === 'CLOSED' ? CLOSED_SEARCH : ''), {
      children: label,
      'aria-current': current ? 'page' : undefined,
      'data-testid': testId,
      className: cn(PILL, current ? 'bg-foreground text-background font-bold' : 'border-qb-outline border'),
    })
  }
  return (
    <section aria-label={t('conversations.listLabel')} data-testid={CONV_IDS.list}
      className="bg-card flex min-w-0 flex-[1_1_360px] flex-col self-start overflow-hidden rounded-2xl border">
      <nav aria-label={t('conversations.filtersLabel')} className="flex gap-1.5 border-b px-3.5 py-3">
        {filter('OPEN', openCount === undefined ? t('conversations.open')
          : t('conversations.openCount', { count: openCount }), CONV_IDS.filterOpen)}
        {filter('CLOSED', t('conversations.closed'), CONV_IDS.filterClosed)}
      </nav>
      {failed ? (
        <div role="status" className="flex items-center gap-3 p-3.5">
          <span className="text-muted-foreground flex-1 text-sm">{t('conversations.failed')}</span>
          <Button variant="outline" size="sm" onClick={onRetry}>{t('conversations.retry')}</Button>
        </div>
      ) : loading || !rows ? (
        <div aria-hidden className="divide-border flex flex-col divide-y">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex gap-3 p-3.5">
              <Skeleton className="size-10 rounded-full" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-[15px] w-2/5" />
                <Skeleton className="h-3 w-3/5" />
                <Skeleton className="h-3.5 w-4/5" />
              </div>
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="text-muted-foreground p-6 text-center text-sm" data-testid={CONV_IDS.empty}>
          {status === 'CLOSED' ? t('conversations.emptyClosed') : t('conversations.empty')}
        </p>
      ) : (
        <ul className="divide-border flex flex-col divide-y">
          {rows.map((row) => {
            const name = row.takerName ?? t('conversations.taker')
            const current = row.conversationId === selected
            const last = row.lastBody === null ? t('conversations.erased')
              : row.lastSender === 'SPONSOR' ? t('conversations.youPrefix') + row.lastBody : row.lastBody
            return (
              <li key={row.conversationId}>
                {spaLink(conversationPath(row.conversationId) + search, {
                  'data-testid': CONV_IDS.row,
                  'data-id': row.conversationId,
                  'data-unread': row.unread ? 'true' : 'false',
                  'aria-current': current ? 'page' : undefined,
                  className: cn('hover:bg-accent/40 focus-visible:ring-ring flex gap-3 p-3.5 outline-none',
                    'focus-visible:ring-2 focus-visible:ring-inset', current && 'bg-primary/5'),
                  children: <>
                    <Avatar className="size-10 flex-none">
                      <AvatarFallback aria-hidden
                        className={cn(initialBackground(row.takerName), 'text-qb-avatar-foreground text-[15px] font-bold')}>
                        {initialOf(name)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex items-baseline gap-1.5">
                        <span className={cn('min-w-0 flex-1 truncate text-[15px]',
                          row.unread ? 'font-extrabold' : 'font-semibold')}>{name}</span>
                        <span className="text-muted-foreground flex-none text-xs">
                          {when(row.lastMessageAt, now, i18n.language, t, false)}</span>
                      </span>
                      <span className="text-muted-foreground truncate text-xs">{publicationLine(row, t)}</span>
                      <span className="truncate text-sm">{last}</span>
                    </span>
                  </>,
                })}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
