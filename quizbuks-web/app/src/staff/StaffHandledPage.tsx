import { FULL_WIDTH_SEGMENTS } from '../wallet/KudosMethodPage'
import { Button, PageState, SegmentedControl } from '@jabiz/ui'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Gift } from 'lucide-react'
import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../frame/EmptyState'
import { LoadMore } from '../frame/LoadMore'
import '../frame/messages'
import { TitleLead } from '../frame/PageLead'
import { Bone, Loading, RowPlaceholder } from '../frame/Placeholder'
import { APP } from '../messages'
import { formatKudos } from '../qb/kudos'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import {
  HANDLED_PERIODS,
  HANDLED_QUERY,
  readHandled,
  readHandledTotals,
  readStaffOf,
  STAFF_QUERY,
  type HandledPeriod,
  type HandledPrize,
} from './api'
import { dayAndTime, monthOf, timeOfDay, zoneName } from './format'
import './messages'

const PAGE = 20

/** One figure (㊼): a period's name, how many prizes ("3 份") and their value ("值 400 学分"). */
function Figure({ label, count, value, testId }: { label: string; count: number; value: unknown; testId: string }) {
  const { t } = useTranslation(APP)
  return (
    <div className="flex flex-col gap-1" data-testid={testId}>
      <span className="text-muted-foreground text-[13px] leading-4">{label}</span>
      <span className="text-[23px] leading-7 font-extrabold tabular-nums" data-testid={`${testId}-count`}>
        {t('staff.handled.count', { count })}
      </span>
      <span className="text-muted-foreground text-[13px] leading-4 tabular-nums" data-testid={`${testId}-value`}>
        {t('staff.handled.value', { amount: formatKudos(value ?? 0) })}
      </span>
    </div>
  )
}

/** A row: the prize and its value, then when, the Taker (masked) and the quiz. */
function HandledRow({ row, period, zone }: { row: HandledPrize; period: HandledPeriod; zone: string | undefined }) {
  const { t, i18n } = useTranslation(APP)
  const when = period === 'TODAY' ? timeOfDay(row.redeemedAt, i18n.language, zone)
    : dayAndTime(row.redeemedAt, i18n.language, zone)
  const line = [when, row.takerName ? t('staff.handled.taker', { name: row.takerName }) : null, row.publicationName]
    .filter(Boolean).join(' · ')
  return (
    <li className="border-border flex flex-col gap-1 border-b px-4 py-3" data-testid="staff-handled-row">
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-[15px] leading-5 font-bold">{row.prizeName ?? row.description}</span>
        <span className="text-muted-foreground shrink-0 text-[13px] tabular-nums" data-testid="staff-handled-row-value">
          {t('staff.handled.value', { amount: formatKudos(row.amount ?? 0) })}
        </span>
      </span>
      <span className="text-muted-foreground text-[13px] leading-4" data-testid="staff-handled-row-line">{line}</span>
    </li>
  )
}

/**
 * What a staff member handed over at their sponsor's counter (Q74; boards ㊼ ㊼b ㊼c): the first row "交付记录" with
 * the Sponsor, today's, the last 7 days' and this month's totals by the deployment's days, and the prizes of a period,
 * newest first, loaded on as the list is scrolled; "全部" in months. Only their own, and only while on the staff.
 */
export function StaffHandledPage() {
  const { t, i18n } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const [period, setPeriod] = useState<HandledPeriod>('TODAY')
  const place = useQuery({ queryKey: STAFF_QUERY, queryFn: readStaffOf })
  const onStaff = !!place.data
  const totals = useQuery({ queryKey: [...HANDLED_QUERY, 'totals'], queryFn: readHandledTotals, enabled: onStaff })
  const list = useInfiniteQuery({
    queryKey: [...HANDLED_QUERY, 'pages', period],
    queryFn: ({ pageParam }) => readHandled(period, pageParam, PAGE),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const read = pages.reduce((sum, page) => sum + page.items.length, 0)
      return last.items.length > 0 && read < last.total ? read : undefined
    },
    enabled: onStaff,
  })
  if (place.isPending) {
    return (
      <Loading className="gap-4" data-testid="staff-handled-loading">
        <Bone.Bar width={40} title />
        <Bone.Bar width={70} />
        <RowPlaceholder count={3} />
      </Loading>
    )
  }
  if (place.isError) {
    return <PageState kind="error" description={problemText(place.error)}
      action={<Button variant="outline" onClick={() => void place.refetch()}>{tQb('retry')}</Button>} />
  }
  if (!place.data) {
    return <EmptyState titleAs="h1" title={t('staff.notStaffTitle')} description={t('staff.notStaff')}
      action={{ label: t('staff.toAccount'), to: '/account/id', testId: 'staff-to-account' }} />
  }
  const sponsor = place.data.sponsorCompany ?? t('staff.theSponsor')
  const zone = totals.data?.zone
  const rows = list.data?.pages.flatMap((page) => page.items) ?? []
  const now = new Date()
  let body
  if (list.isPending) body = <Loading><RowPlaceholder count={3} /></Loading>
  else if (list.isError && rows.length === 0) {
    body = <p className="text-destructive text-sm" role="alert">{problemText(list.error)}</p>
  } else if (rows.length === 0) {
    // ㊼c: the board's one plain grey line, no title.
    body = <EmptyState description={t(`staff.handled.none.${period}`)} data-testid="staff-handled-none" />
  } else {
    // "全部" (㊼b) in months, newest first as the rows come; the other periods as one list.
    const groups: { key: string; label: string | null; rows: HandledPrize[] }[] = []
    for (const row of rows) {
      const month = period === 'ALL' ? monthOf(row.redeemedAt, i18n.language, zone, now) : { key: '', label: null }
      const last = groups[groups.length - 1]
      if (last && last.key === month.key) last.rows.push(row)
      else groups.push({ key: month.key, label: month.label, rows: [row] })
    }
    body = (
      <div className="flex flex-col" aria-label={t('staff.handled.listLabel')} role="group">
        {groups.map((group) => (
          <Fragment key={group.key}>
            {group.label && (
              <h2 className="text-muted-foreground px-0 pt-4 pb-1 text-[13px] font-bold" data-testid="staff-handled-month">
                {group.label}
              </h2>
            )}
            <ul className="border-border -mx-4 flex flex-col border-t">
              {group.rows.map((row) => <HandledRow key={row.redemptionId} row={row} period={period} zone={zone} />)}
            </ul>
          </Fragment>
        ))}
        <LoadMore hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} error={list.isFetchNextPageError}
          cause={list.error} onMore={() => void list.fetchNextPage()} />
      </div>
    )
  }
  return (
    <section className="flex flex-col gap-4" aria-labelledby="staff-handled-title" data-testid="staff-handled">
      <TitleLead icon={Gift} id="staff-handled-title" title={t('staff.handled.title')}
        note={t('staff.handled.intro', { sponsor })} />
      {totals.data && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-3 gap-2" data-testid="staff-handled-totals">
            <Figure label={t('staff.handled.periods.TODAY')} count={totals.data.todayCount}
              value={totals.data.todayValue} testId="staff-handled-today" />
            <Figure label={t('staff.handled.periods.WEEK')} count={totals.data.weekCount}
              value={totals.data.weekValue} testId="staff-handled-week" />
            <Figure label={t('staff.handled.periods.MONTH')} count={totals.data.monthCount}
              value={totals.data.monthValue} testId="staff-handled-this-month" />
          </div>
          <p className="text-muted-foreground text-xs" data-testid="staff-handled-zone">
            {t('staff.handled.zone', { zone: zoneName(t, totals.data.zone, i18n.language) })}
          </p>
        </div>
      )}
      <SegmentedControl<HandledPeriod> value={period} aria-label={t('staff.handled.period')}
        // ㊼: the board's switch spans the column, four equal parts.
        data-testid="staff-handled-period" onChange={setPeriod} className={FULL_WIDTH_SEGMENTS}
        options={HANDLED_PERIODS.map((p) => ({ value: p, label: t(`staff.handled.periods.${p}`) }))} />
      {body}
    </section>
  )
}
