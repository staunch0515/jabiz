import { i18n } from '@jabiz/client'
import { Button, cn, Skeleton } from '@jabiz/ui'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import type { NoticeRow } from '../../notices/api'
import { withIssue } from '../../qb/issue'
import { useMySponsor } from '../../profile/api'
import { pickText } from '../../qb/legal'
import { noticeFate, noticeNumbers, noticeState } from './format'
import { NOTICE_ID } from './ids'
import './messages'
import { InfoTip } from '../../infotip/InfoTip'

/** The narrow columns of the numbers (board: 90 px each, narrower on a phone). */
const NUMBER = 'w-16 shrink-0 text-right whitespace-nowrap sm:w-[90px]'
/** The opens column: "180（36%）" on one line, also on a phone. */
const READS = 'w-[5.75rem] shrink-0 text-right whitespace-nowrap sm:w-[90px]'
/** The three numbers as one group at the right, so that on a phone they stay under their headings. */
const NUMBERS = 'ml-auto flex shrink-0 gap-4'

/**
 * "我发的通知" (board S19, left column): one row per notice, its title, publication and state, then received, opened
 * and started; the note on the numbers under it. A row opens its notice in the right column.
 */
export function NoticeTable({ rows, loading, failed, onRetry, selected, invited, now, onOpen }: {
  rows: NoticeRow[]
  loading: boolean
  failed: boolean
  onRetry: () => void
  selected: string | null
  /** Whether a publication is only for the invited Takers (as far as the page knows it). */
  invited: (publicationId: string | null) => boolean
  now: Date
  onOpen: (row: NoticeRow) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const language = i18n.language
  // The Sponsor's own notices: in the interface language, else as they wrote them (their language).
  const author = useMySponsor().data?.language ?? null
  return (
    <section aria-label={t('scholarNotices.label')} data-testid={NOTICE_ID.table}
      className="bg-card min-w-0 flex-[999_1_640px] overflow-hidden rounded-2xl border">
      <div className="text-muted-foreground flex gap-4 border-b px-5 py-3 text-[13px] font-bold">
        {/* S0i: how the numbers are counted, behind an ⓘ after the head 「通知」 (it was the table's foot). */}
        <span className="flex min-w-0 flex-[1_1_280px] items-center">
          <span aria-hidden>{t('scholarNotices.columns.notice')}</span>
          <InfoTip label={t('scholarNotices.columns.notice')} testId={NOTICE_ID.hint}>{t('scholarNotices.statsHint')}</InfoTip>
        </span>
        <span className={NUMBERS} aria-hidden>
          <span className={NUMBER}>{t('scholarNotices.columns.reach')}</span>
          <span className={READS}>{t('scholarNotices.columns.reads')}</span>
          <span className={NUMBER}>{t('scholarNotices.columns.starts')}</span>
        </span>
      </div>
      {failed ? (
        <div role="status" className="flex items-center gap-3.5 border-b px-5 py-3.5" data-testid={NOTICE_ID.error}>
          <span className="text-muted-foreground flex-1">{t('scholarNotices.failed')}</span>
          <Button variant="outline" onClick={onRetry}>{t('scholarNotices.retry')}</Button>
        </div>
      ) : loading ? (
        [['60%', '40%'], ['52%', '36%'], ['56%', '30%']].map(([first, second], i) => (
          <div key={i} className="flex flex-col gap-2 border-b px-5 py-4">
            <Skeleton className="h-[15px]" style={{ width: first }} />
            <Skeleton className="h-3" style={{ width: second }} />
          </div>
        ))
      ) : rows.length === 0 ? (
        <p className="text-muted-foreground border-b px-5 py-4" data-testid={NOTICE_ID.empty}>
          {t('scholarNotices.empty')}
        </p>
      ) : (
        <ul>
          {rows.map((row) => {
            const title = pickText(row.title, language, author)
            const numbers = noticeNumbers(row, t, language)
            const fate = noticeFate(row, t)
            const current = row.broadcastId === selected
            return (
              <li key={row.broadcastId} className="border-b">
                <button type="button" onClick={() => onOpen(row)} aria-current={current ? 'true' : undefined}
                  data-testid={NOTICE_ID.row} data-status={row.status} data-id={row.broadcastId}
                  className={cn('hover:bg-accent/40 focus-visible:ring-ring flex w-full flex-wrap items-center',
                    'gap-x-4 gap-y-1 px-5 py-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset',
                    current && 'bg-accent')}>
                  <span className="flex min-w-0 flex-[1_1_280px] flex-col gap-[3px]">
                    <span className="text-[15px] font-extrabold break-words" lang={title.lang}>{title.text || '—'}</span>
                    {row.publicationName && (
                      <span className="text-muted-foreground text-[13px]">{withIssue(row.publicationName, row, t)}</span>
                    )}
                    <span className={cn('text-[13px] font-bold', row.status === 'DRAFT' ? 'text-primary'
                      : 'text-muted-foreground')} data-testid={NOTICE_ID.state}>
                      {noticeState(row, t, language, now, invited(row.publicationId))}
                    </span>
                    {fate && <span className="text-muted-foreground text-[13px]" data-testid={NOTICE_ID.fate}>{fate}</span>}
                  </span>
                  <span className={NUMBERS}>
                    <span className={cn(NUMBER, 'text-[15px] font-bold')} data-testid={NOTICE_ID.reach}>
                      <span className="sr-only">{t('scholarNotices.columns.reach')} </span>{numbers.reach}
                    </span>
                    <span className={cn(READS, 'text-[15px]')} data-testid={NOTICE_ID.reads}>
                      <span className="sr-only">{t('scholarNotices.columns.reads')} </span>{numbers.reads}
                    </span>
                    <span className={cn(NUMBER, 'text-[15px]')} data-testid={NOTICE_ID.starts}>
                      <span className="sr-only">{t('scholarNotices.columns.starts')} </span>{numbers.starts}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
