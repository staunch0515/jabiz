import { Button, Input, Label, Skeleton } from '@jabiz/ui'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { readStaff } from '../../publishing/api'
import { problemText } from '../../qb/problems'
import { spaLink } from '../../shell/links'
import { prizesDonePath } from '../../shell/paths'
import { useShellState } from '../../shell/context'
import { byTime, PRIZES_DONE_QUERY, readPrizesDone, readProvidedDone, startOfToday, type DoneRow } from './api'
import { shortDate } from '../../rows/RowList'
import { prizeText, whenText } from './format'
import { PlaceholderLine, POLL_EVERY, RowsPlaceholder } from './PrizeQueue'
import { PRIZES_IDS } from './ids'
import './messages'

/** How many of today's the page lists; "看全部已完成的" has them all. */
const TODAY_ROWS = 5
const PAGE_SIZE = 20

/**
 * What was done, the Sponsor's own and (Q89b-1, when they provide benefits) the other Sponsors' benefits they handed
 * over, merged by time: the first `limit` of both from the start, so a later page reads the earlier ones again.
 */
async function readDone(benefits: boolean, since: string | null, q: string | null, handledBy: string | null,
  offset: number, limit: number) {
  if (!benefits) return readPrizesDone({ since, q, handledBy, offset, limit })
  const [own, provided] = await Promise.all([readPrizesDone({ since, q, handledBy, offset: 0, limit: offset + limit }),
    readProvidedDone({ since, q, handledBy, limit: offset + limit })])
  const items = [...own.items, ...provided.items].sort((a, b) => byTime(b.doneAt, a.doneAt))
  return { items: items.slice(offset, offset + limit), total: own.total + provided.total }
}

/**
 * Cash paid or a prize sent (board S15–17b): 「已付 · 学者已确认」, 「已发送 …7Q2M · 等学者确认（12月9日前）」; one the
 * system handed out at once has no time to confirm by, so only 「已发送」 and its last characters.
 */
function paidOrSent(row: DoneRow, lang: string, t: TFunction): string {
  const sent = row.how === 'SENT'
  const hint = sent && row.hint ? ` ${row.hint}` : ''
  if (row.confirmed) return t(sent ? 'prizes.done.how.sentConfirmed' : 'prizes.done.how.paidConfirmed', { hint })
  if (row.confirmBy) {
    return t(sent ? 'prizes.done.how.sentWaiting' : 'prizes.done.how.paidWaiting',
      { hint, date: shortDate(new Date(row.confirmBy), lang) })
  }
  return t(sent ? 'prizes.done.how.SENT' : 'prizes.done.how.PAID', { hint })
}

/** "谁 · 奖品 / 怎么领走的 / 时间", the board's row of what was done. */
function DoneLine({ row, now }: { row: DoneRow; now: Date }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const how = row.how === 'STAFF'
    ? row.handlerName ? t('prizes.done.how.STAFF', { name: row.handlerName }) : t('prizes.done.how.STAFF_UNNAMED')
    : row.how === 'PAID' || row.how === 'SENT' ? paidOrSent(row, i18n.language, t)
      : t(`prizes.done.how.${row.how}`)
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-1 px-5 py-3" data-testid={PRIZES_IDS.doneRow}
      data-kind={row.kind} data-how={row.how} data-id={row.itemId}>
      <span className="min-w-0 flex-[1_1_260px] break-words">
        {row.takerName ?? t('prizes.taker')} · {row.kind === 'DIGITAL' ? (row.description ?? '').split('\n')[0]
          : prizeText(row.kind, row.description, row.amount, t, i18n.language)}
      </span>
      {/* Walk B S15-4: at 390 how and when share the second line (the time no longer wraps alone, indented). */}
      <span className="text-muted-foreground min-w-0 flex-[1_1_180px] text-[13px] sm:flex-[0_0_260px]"
        data-testid="prize-done-how">{how}</span>
      {/* S34 history: an older time on one line (「11月28日 18:02」), never broken in two. */}
      <span className="text-muted-foreground min-w-20 shrink-0 text-right text-[13px] whitespace-nowrap" data-testid="prize-done-when">
        {whenText(row.doneAt, now, i18n.language, t, true)}
      </span>
    </li>
  )
}

const CARD = 'bg-card divide-border flex flex-col divide-y overflow-hidden rounded-xl border'

/**
 * "今天已完成 N 份" (board S15–17): today's latest, then the way to all of them. With `handledBy` (from the address) only
 * those that person handed over, and the way to all of theirs.
 */
export function DoneToday({ handledBy }: { handledBy?: string }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { benefits } = useShellState()
  const [since] = useState(() => startOfToday())
  const done = useQuery({ queryKey: [...PRIZES_DONE_QUERY, 'today', since, benefits, handledBy ?? null],
    queryFn: () => readDone(benefits, since, null, handledBy ?? null, 0, TODAY_ROWS),
    refetchInterval: POLL_EVERY, refetchIntervalInBackground: false })
  const now = new Date(done.dataUpdatedAt)
  return (
    <section aria-labelledby="prizes-done-title" className="mt-2 flex flex-col gap-3" data-testid={PRIZES_IDS.done}>
      <div className="flex items-baseline gap-2.5">
        <h2 id="prizes-done-title" className="text-lg font-bold">{t('prizes.done.title')}</h2>
        {/* Grey while the count is read, in its place beside the title (2026-12-20: it appeared). */}
        {done.data ? (
          <span className="text-muted-foreground text-sm" data-testid="prizes-done-count">
            {t('prizes.done.count', { count: done.data.total.toLocaleString(i18n.language) })}
          </span>
        ) : done.isPending && (
          <span className="relative text-sm" aria-hidden data-testid="prizes-done-count">
            <span className="invisible">{t('prizes.done.count', { count: (0).toLocaleString(i18n.language) })}</span>
            <span className="absolute inset-0 flex items-center"><Skeleton className="h-3.5 w-full" /></span>
          </span>
        )}
      </div>
      {done.isError ? (
        <div role="status" className="bg-card flex items-center gap-3.5 rounded-xl border px-5 py-4">
          <span className="text-muted-foreground flex-1">{problemText(done.error)}</span>
          <Button variant="outline" className="rounded-full" onClick={() => void done.refetch()}>{t('prizes.retry')}</Button>
        </div>
      ) : (
        // The card and its link are there from the start; a grey line where its rows come (2026-12-20).
        <div className={CARD}>
          {done.isPending ? <PlaceholderLine /> : done.data.items.length === 0 ? (
            <p className="text-muted-foreground px-5 py-4" data-testid="prizes-done-none">{t('prizes.done.none')}</p>
          ) : (
            <ul className={'divide-border flex flex-col divide-y'}>
              {done.data.items.map((row) => <DoneLine key={`${row.kind}-${row.itemId}`} row={row} now={now} />)}
            </ul>
          )}
          {spaLink(prizesDonePath(handledBy), {
            'data-testid': PRIZES_IDS.doneAll,
            className: 'text-primary hover:bg-accent/40 focus-visible:ring-ring flex items-center justify-between px-5 '
              + 'py-3 text-sm font-bold outline-none focus-visible:ring-2 focus-visible:ring-inset',
            children: <>{t('prizes.done.all')}<ChevronRight aria-hidden className="size-4" /></>,
          })}
        </div>
      )}
    </section>
  )
}

/**
 * S34 看交付记录 lands here filtered to one person: the line says whose, and offers everyone's (Q119n). The name is the
 * staff list's (the same query as the staff page), else a row's handler, else "this staff member".
 */
function HandledByLine({ handledBy, rows }: { handledBy: string; rows?: readonly DoneRow[] }) {
  const { t } = useTranslation(SPONSOR)
  const self = handledBy === 'SELF'
  const staff = useQuery({ queryKey: ['qb', 'staff'], queryFn: readStaff, enabled: !self })
  const name = staff.data?.find((member) => member.userId === handledBy)?.displayName
    ?? rows?.find((row) => row.handlerName)?.handlerName ?? t('prizes.all.someone')
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2" role="status" data-testid="prizes-done-handled-by">
      <span className="font-semibold">{self ? t('prizes.all.filteredToSelf') : t('prizes.all.filteredTo', { name })}</span>
      {spaLink(prizesDonePath(), {
        'data-testid': 'prizes-done-clear',
        className: 'border-input hover:bg-accent focus-visible:ring-ring inline-flex h-8 items-center rounded-full border '
          + 'px-3 text-sm font-medium outline-none focus-visible:ring-2',
        children: t('prizes.all.clearFilter'),
      })}
    </div>
  )
}

/**
 * Every prize done, one row each, found by taker or publication (`q`), a page at a time; with `handledBy` (from the
 * address, Q119g S34 看交付记录) only those that person handed over, kept while searching and paging.
 */
export function DoneAll({ handledBy }: { handledBy?: string }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  const { benefits } = useShellState()
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const done = useQuery({ queryKey: [...PRIZES_DONE_QUERY, 'all', q, page, benefits, handledBy ?? null],
    queryFn: () => readDone(benefits, null, q, handledBy ?? null, page * PAGE_SIZE, PAGE_SIZE), placeholderData: keepPreviousData })
  const now = new Date(done.dataUpdatedAt)
  const total = done.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const search = (event: FormEvent) => {
    event.preventDefault()
    setQ(text.trim())
    setPage(0)
  }
  return (
    <div className="flex flex-col gap-3">
      {handledBy && <HandledByLine handledBy={handledBy} rows={done.data?.items} />}
      <form role="search" onSubmit={search} className="flex max-w-md gap-2">
        <Label htmlFor={`${id}-q`} className="sr-only">{t('prizes.all.search')}</Label>
        <Input id={`${id}-q`} type="search" className="px-4" value={text} maxLength={100} placeholder={t('prizes.all.search')}
          data-testid={PRIZES_IDS.doneSearch} onChange={(event) => setText(event.target.value)} />
        <Button type="submit" variant="outline" className="rounded-full">{t('prizes.all.searchButton')}</Button>
      </form>
      {done.isError ? (
        <div role="status" className="bg-card flex items-center gap-3.5 rounded-xl border px-5 py-4">
          <span className="text-muted-foreground flex-1">{problemText(done.error)}</span>
          <Button variant="outline" className="rounded-full" onClick={() => void done.refetch()}>{t('prizes.retry')}</Button>
        </div>
      ) : done.isPending ? <RowsPlaceholder /> : done.data.items.length === 0 ? (
        <p className="bg-card text-muted-foreground rounded-xl border px-5 py-4" data-testid="prizes-done-none">
          {t(q ? 'prizes.all.noMatch' : 'prizes.all.none')}
        </p>
      ) : (
        <>
          <ul className={CARD} aria-busy={done.isPlaceholderData || undefined}>
            {done.data.items.map((row) => <DoneLine key={`${row.kind}-${row.itemId}`} row={row} now={now} />)}
          </ul>
          <div className="text-muted-foreground flex flex-wrap items-center gap-3 text-sm">
            <span>{t('prizes.all.total', { count: total.toLocaleString(i18n.language) })}</span>
            {pages > 1 && <>
              <Button variant="outline" size="sm" className="rounded-full" disabled={page === 0} data-testid="prizes-done-previous"
                onClick={() => setPage((p) => p - 1)}>{t('prizes.all.previous')}</Button>
              <span>{t('prizes.all.page', { page: page + 1, pages })}</span>
              <Button variant="outline" size="sm" className="rounded-full" disabled={page + 1 >= pages} data-testid="prizes-done-next"
                onClick={() => setPage((p) => p + 1)}>{t('prizes.all.next')}</Button>
            </>}
          </div>
        </>
      )}
    </div>
  )
}
