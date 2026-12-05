import { Button, cn, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { Announcements } from '../../notices/Announcements'
import {
  NOTICES_QUERY,
  readNotices,
  readPublicationOptions,
  readUnreadAnnouncements,
  UNREAD_ANNOUNCEMENTS_QUERY,
} from '../../notices/api'
import { navigate } from '../../qb/router'
import { AreaPageHeader } from '../../shell/AreaPageHeader'
import { NOTICES_PATH } from '../../shell/paths'
import { NOTICE_ID } from './ids'
import { NoticeComposer, NoticeView } from './NoticeComposer'
import { NoticeTable } from './NoticeTable'
import './messages'

const noticePath = (broadcastId: string) => `${NOTICES_PATH}?notice=${encodeURIComponent(broadcastId)}`

/** The right column while the notice it opens is read: grey placeholders. */
function ComposerPlaceholder() {
  return (
    <div className="bg-card flex min-w-0 flex-[1_1_420px] flex-col gap-3.5 rounded-2xl border p-5" aria-hidden>
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  )
}

/**
 * 通知与公告 (board S19, Q119e): "我发的通知" — the Sponsor's notices to the Takers of a publication, with what the
 * day's count says, beside the one being written or read — and "平台公告", the platform's announcements. `adding`
 * (`?new=1`) opens an empty notice; `noticeId` (`?notice=`) that notice.
 */
export function NoticesPage({ adding, noticeId }: { adding: boolean; noticeId?: string }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const [now] = useState(() => new Date())
  const [tab, setTab] = useState<'mine' | 'inbox'>('mine')
  const [selected, setSelected] = useState<string | null>(noticeId ?? null)
  // A new notice each time "写通知" is pressed here (the address may already say `?new=1`).
  const [fresh, setFresh] = useState(0)
  const notices = useQuery({ queryKey: NOTICES_QUERY, queryFn: readNotices })
  const publications = useQuery({ queryKey: [...NOTICES_QUERY, 'publications'], queryFn: readPublicationOptions })
  const unread = useQuery({ queryKey: UNREAD_ANNOUNCEMENTS_QUERY, queryFn: readUnreadAnnouncements })
  const unreadCount = unread.data?.length ?? 0
  const rows = notices.data ?? []
  const row = selected ? rows.find((notice) => notice.broadcastId === selected) ?? null : null
  const invited = (publicationId: string | null) => publicationId != null
    && publications.data?.find((option) => option.publicationId === publicationId)?.audience === 'INVITED'

  // On a phone the right column is under the list: the notice opened is brought into view.
  useEffect(() => {
    if (!noticeId || !notices.isSuccess || !window.matchMedia?.('(max-width: 768px)').matches) return
    document.querySelector(`[data-testid="${NOTICE_ID.composer}"]`)?.scrollIntoView?.({ block: 'start' })
  }, [noticeId, notices.isSuccess])

  const writeNew = () => {
    setTab('mine')
    if (adding && !noticeId) {
      setSelected(null)
      setFresh((n) => n + 1)
    } else {
      navigate(`${NOTICES_PATH}?new=1`)
    }
  }

  const editing = !selected || row?.status === 'DRAFT' || (notices.isSuccess && !row)
  const right = selected && notices.isPending ? <ComposerPlaceholder />
    : !editing && row ? <NoticeView key={`view:${row.broadcastId}`} row={row} now={now}
      invited={invited(row.publicationId)} />
      : (
        <NoticeComposer key={`edit:${noticeId ?? 'new'}:${fresh}:${noticeId ? row?.status ?? '' : ''}`}
          row={row && row.broadcastId === noticeId ? row : null} publications={publications.data}
          onSaved={setSelected}
          onDone={(broadcastId) => {
            if (!broadcastId) writeNew()
            else if (broadcastId !== noticeId) navigate(noticePath(broadcastId))
            // Sent, or changed elsewhere: read it again and open it afresh.
            else void notices.refetch().then(() => setFresh((n) => n + 1))
          }} />
      )

  const tabClass = (current: boolean) => cn('flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-bold',
    'focus-visible:ring-ring outline-none focus-visible:ring-2',
    current ? 'bg-foreground text-background border-foreground' : 'bg-card text-foreground border-input')

  return (
    <section className="flex flex-col gap-[18px]" data-testid={NOTICE_ID.page}>
      <AreaPageHeader title={t('shell.areas.scholars')} description={t('scholarNotices.intro')} />
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label={t('scholarNotices.tabs.label')} className="flex flex-wrap gap-2">
          <button type="button" role="tab" id={`${id}-mine`} aria-selected={tab === 'mine'}
            aria-controls={`${id}-mine-panel`} className={tabClass(tab === 'mine')} data-testid={NOTICE_ID.tabMine}
            onClick={() => setTab('mine')}>
            {t('scholarNotices.tabs.mine')}
          </button>
          <button type="button" role="tab" id={`${id}-inbox`} aria-selected={tab === 'inbox'}
            aria-controls={`${id}-inbox-panel`} className={tabClass(tab === 'inbox')} data-testid={NOTICE_ID.tabInbox}
            onClick={() => setTab('inbox')}>
            {t('scholarNotices.tabs.inbox')}
            {unreadCount > 0 && ' '}
            {unreadCount > 0 && (
              <span className={tab === 'inbox' ? undefined : 'text-primary'}>
                {t('scholarNotices.tabs.fresh', { count: unreadCount })}
              </span>
            )}
          </button>
        </div>
        <span className="flex-1" />
        <Button className="rounded-full" onClick={writeNew} data-testid={NOTICE_ID.new}>
          {t('scholarNotices.write')}
        </Button>
      </div>
      {tab === 'mine' ? (
        <div role="tabpanel" id={`${id}-mine-panel`} aria-labelledby={`${id}-mine`}
          className="flex flex-wrap items-start gap-5">
          <NoticeTable rows={rows} loading={notices.isPending} failed={notices.isError}
            onRetry={() => void notices.refetch()} selected={selected} invited={invited} now={now}
            onOpen={(notice) => {
              if (notice.broadcastId !== noticeId) navigate(noticePath(notice.broadcastId))
            }} />
          {right}
        </div>
      ) : (
        <div role="tabpanel" id={`${id}-inbox-panel`} aria-labelledby={`${id}-inbox`} data-testid={NOTICE_ID.inbox}>
          <Announcements />
        </div>
      )}
    </section>
  )
}
